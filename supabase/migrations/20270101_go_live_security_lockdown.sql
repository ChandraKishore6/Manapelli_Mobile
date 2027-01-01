-- ManaPelli Go-Live Emergency Security Lockdown & RPC Migration
-- Project: npvmvqminzgbuxibonta (shared with bureau-bond-hub website)
-- Verified safe for bureau-bond-hub: website uses service_role (supabaseAdmin) for social tables,
-- createSignedUrl for profile-images, and does NOT call the revoked legacy OTP/trigger RPCs.
-- Run this ONCE in Supabase Dashboard -> SQL Editor.

BEGIN;

-- ============================================================================
-- 1. REVOKE PUBLIC/ANON EXECUTE ON DANGEROUS SECURITY DEFINER FUNCTIONS
--    (generate_password_reset_otp & generate_registration_otp were returning
--     raw otp_code directly to unauthenticated anon callers!)
-- ============================================================================
REVOKE ALL ON FUNCTION public.generate_password_reset_otp(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.generate_registration_otp(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reset_password_with_otp(text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.verify_registration_otp(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_bureau_activation() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_profile_activation() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_deleted_profile() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.get_profile_image_urls(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_profile_image_urls(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.delete_user_account() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_user_account() TO authenticated, service_role;

-- ============================================================================
-- 2. DROP LEGACY TRIGGERS THAT INSERT BROKEN auth.users ROWS (NO auth.identities)
--    OR OVERWRITE EXISTING auth.users PASSWORDS ON EMAIL COLLISION
--    (Both mobile & web now create Auth users properly via auth.admin.createUser)
-- ============================================================================
DROP TRIGGER IF EXISTS tr_bureau_activation ON public.bureaus;
DROP TRIGGER IF EXISTS tr_profile_activation ON public.profiles;

-- ============================================================================
-- 3. HELPER FUNCTIONS (private schema)
-- ============================================================================
CREATE OR REPLACE FUNCTION private.owns_profile(_user_id uuid, _profile_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = _profile_id AND user_id = _user_id
  );
$function$;

CREATE OR REPLACE FUNCTION private.has_accepted_interest(_a uuid, _b uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.interests i
    WHERE i.status = 'accepted'
      AND (
        (i.sender_profile_id = _a AND i.receiver_profile_id = _b)
        OR (i.sender_profile_id = _b AND i.receiver_profile_id = _a)
      )
  );
$function$;

CREATE OR REPLACE FUNCTION private.is_blocked_pair(_a uuid, _b uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.user_blocks ub
    WHERE (ub.blocker_profile_id = _a AND ub.blocked_profile_id = _b)
       OR (ub.blocker_profile_id = _b AND ub.blocked_profile_id = _a)
  );
$function$;

-- ============================================================================
-- 4. TIGHTEN get_profile_image_urls(uuid) WITH AUTH & SCOPING
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_profile_image_urls(p_profile_id uuid)
RETURNS TABLE(storage_path text, is_cover boolean, sort_order integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_target record;
  v_me record;
BEGIN
  IF v_uid IS NULL THEN RETURN; END IF;

  SELECT id, bureau_id, user_id, status, allow_cross_bureau
  INTO v_target
  FROM public.profiles
  WHERE id = p_profile_id
  LIMIT 1;

  IF v_target.id IS NULL THEN RETURN; END IF;

  IF v_target.user_id = v_uid
     OR private.is_master_admin(v_uid)
     OR private.is_bureau_admin_of(v_uid, v_target.bureau_id) THEN
    RETURN QUERY
      SELECT pi.storage_path, pi.is_cover, pi.sort_order
      FROM public.profile_images pi
      WHERE pi.profile_id = p_profile_id
      ORDER BY pi.sort_order ASC;
    RETURN;
  END IF;

  SELECT id, bureau_id INTO v_me
  FROM public.profiles
  WHERE user_id = v_uid AND status = 'approved'
  LIMIT 1;

  IF v_me.id IS NULL OR v_target.status <> 'approved' THEN RETURN; END IF;
  IF private.is_blocked_pair(v_me.id, v_target.id) THEN RETURN; END IF;

  IF v_target.bureau_id = v_me.bureau_id OR COALESCE(v_target.allow_cross_bureau, true) = true THEN
    RETURN QUERY
      SELECT pi.storage_path, pi.is_cover, pi.sort_order
      FROM public.profile_images pi
      WHERE pi.profile_id = p_profile_id
      ORDER BY pi.sort_order ASC;
  END IF;
END;
$function$;

-- ============================================================================
-- 5. FIX delete_user_account() EVEN WHEN user_roles ROW IS MISSING
-- ============================================================================
CREATE OR REPLACE FUNCTION public.delete_user_account()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_is_admin boolean;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = v_user_id AND role IN ('master_admin', 'bureau_admin')
  ) INTO v_is_admin;

  IF NOT v_is_admin THEN
    DELETE FROM public.profiles WHERE user_id = v_user_id;
  END IF;

  DELETE FROM public.user_roles WHERE user_id = v_user_id;
  DELETE FROM auth.users WHERE id = v_user_id;
END;
$function$;

-- ============================================================================
-- 6. FIX submit_bureau_application() SLUG TRUNCATION (<= 42 chars)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.submit_bureau_application(
  p_name text,
  p_email text,
  p_phone text DEFAULT NULL::text,
  p_location text DEFAULT NULL::text,
  p_about_us text DEFAULT NULL::text,
  p_logo_url text DEFAULT NULL::text,
  p_community_ids uuid[] DEFAULT NULL::uuid[]
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  new_bureau_id uuid;
  comm_id uuid;
  generated_slug text;
BEGIN
  generated_slug := lower(regexp_replace(coalesce(p_name, ''), '[^a-zA-Z0-9]+', '-', 'g'));
  generated_slug := trim(both '-' from generated_slug);
  generated_slug := left(generated_slug, 34);
  generated_slug := trim(both '-' from generated_slug);
  IF generated_slug = '' THEN generated_slug := 'bureau'; END IF;
  generated_slug := generated_slug || '-' || lower(substring(md5(random()::text || clock_timestamp()::text) from 1 for 5));

  INSERT INTO public.bureaus (
    name, slug, contact_email, pending_admin_email, contact_phone, location, about_us, logo_url, status
  ) VALUES (
    trim(p_name), generated_slug, lower(trim(p_email)), lower(trim(p_email)),
    nullif(trim(coalesce(p_phone, '')), ''), nullif(trim(coalesce(p_location, '')), ''),
    nullif(trim(coalesce(p_about_us, '')), ''), nullif(trim(coalesce(p_logo_url, '')), ''),
    'pending'::public.bureau_status
  ) RETURNING id INTO new_bureau_id;

  IF p_community_ids IS NOT NULL THEN
    FOREACH comm_id IN ARRAY p_community_ids LOOP
      INSERT INTO public.bureau_communities (bureau_id, community_id)
      VALUES (new_bureau_id, comm_id)
      ON CONFLICT DO NOTHING;
    END LOOP;
  END IF;

  RETURN new_bureau_id;
END;
$function$;

-- ============================================================================
-- 7. SYMMETRIC UNIQUE INDEX ON interests (verified 0 existing dup pairs)
-- ============================================================================
CREATE UNIQUE INDEX IF NOT EXISTS interests_symmetric_pair_uidx
  ON public.interests (
    LEAST(sender_profile_id, receiver_profile_id),
    GREATEST(sender_profile_id, receiver_profile_id)
  );

-- ============================================================================
-- 8. LOCK DOWN RLS & GRANTS ON messages, interests, profile_views, user_blocks, user_reports
-- ============================================================================
REVOKE ALL ON TABLE public.messages FROM anon;
REVOKE ALL ON TABLE public.interests FROM anon;
REVOKE ALL ON TABLE public.profile_views FROM anon;
REVOKE ALL ON TABLE public.user_blocks FROM anon;
REVOKE ALL ON TABLE public.user_reports FROM anon;

REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.messages FROM authenticated;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.interests FROM authenticated;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.profile_views FROM authenticated;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.user_blocks FROM authenticated;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.user_reports FROM authenticated;

DROP POLICY IF EXISTS "Enable all access for authenticated and service_role" ON public.messages;
DROP POLICY IF EXISTS "Allow public insert messages" ON public.messages;
DROP POLICY IF EXISTS "Allow public select messages" ON public.messages;
DROP POLICY IF EXISTS "Allow public update messages" ON public.messages;
CREATE POLICY "Participants can view own messages" ON public.messages
  FOR SELECT TO authenticated
  USING (
    private.owns_profile(auth.uid(), sender_profile_id)
    OR private.owns_profile(auth.uid(), receiver_profile_id)
    OR private.is_master_admin(auth.uid())
  );
CREATE POLICY "Sender can insert message" ON public.messages
  FOR INSERT TO authenticated
  WITH CHECK (
    private.owns_profile(auth.uid(), sender_profile_id)
    AND sender_user_id = auth.uid()
    AND NOT private.is_blocked_pair(sender_profile_id, receiver_profile_id)
  );
CREATE POLICY "Receiver can mark message read" ON public.messages
  FOR UPDATE TO authenticated
  USING (private.owns_profile(auth.uid(), receiver_profile_id))
  WITH CHECK (private.owns_profile(auth.uid(), receiver_profile_id));

DROP POLICY IF EXISTS "Enable all access for interests" ON public.interests;
DROP POLICY IF EXISTS "Allow public delete interests" ON public.interests;
DROP POLICY IF EXISTS "Allow public insert interests" ON public.interests;
DROP POLICY IF EXISTS "Allow public select interests" ON public.interests;
DROP POLICY IF EXISTS "Allow public update interests" ON public.interests;
CREATE POLICY "Participants can view own interests" ON public.interests
  FOR SELECT TO authenticated
  USING (
    private.owns_profile(auth.uid(), sender_profile_id)
    OR private.owns_profile(auth.uid(), receiver_profile_id)
    OR private.is_master_admin(auth.uid())
  );
CREATE POLICY "Sender can create interest" ON public.interests
  FOR INSERT TO authenticated
  WITH CHECK (
    private.owns_profile(auth.uid(), sender_profile_id)
    AND NOT private.is_blocked_pair(sender_profile_id, receiver_profile_id)
  );
CREATE POLICY "Participants can update interest status" ON public.interests
  FOR UPDATE TO authenticated
  USING (
    private.owns_profile(auth.uid(), sender_profile_id)
    OR private.owns_profile(auth.uid(), receiver_profile_id)
  )
  WITH CHECK (
    private.owns_profile(auth.uid(), sender_profile_id)
    OR private.owns_profile(auth.uid(), receiver_profile_id)
  );
CREATE POLICY "Sender can delete own interest" ON public.interests
  FOR DELETE TO authenticated
  USING (private.owns_profile(auth.uid(), sender_profile_id));

DROP POLICY IF EXISTS "Enable all access for profile_views" ON public.profile_views;
DROP POLICY IF EXISTS "Allow public insert profile_views" ON public.profile_views;
DROP POLICY IF EXISTS "Allow public select profile_views" ON public.profile_views;
CREATE POLICY "Users can view own profile views" ON public.profile_views
  FOR SELECT TO authenticated
  USING (
    private.owns_profile(auth.uid(), viewer_profile_id)
    OR private.owns_profile(auth.uid(), viewed_profile_id)
    OR private.is_master_admin(auth.uid())
  );
CREATE POLICY "Users can record own profile view" ON public.profile_views
  FOR INSERT TO authenticated
  WITH CHECK (private.owns_profile(auth.uid(), viewer_profile_id));

DROP POLICY IF EXISTS "Enable all access for user_blocks" ON public.user_blocks;
CREATE POLICY "Users manage own user_blocks" ON public.user_blocks
  FOR ALL TO authenticated
  USING (
    private.owns_profile(auth.uid(), blocker_profile_id)
    OR private.is_master_admin(auth.uid())
  )
  WITH CHECK (private.owns_profile(auth.uid(), blocker_profile_id));
CREATE POLICY "Blocked user can see block existence" ON public.user_blocks
  FOR SELECT TO authenticated
  USING (private.owns_profile(auth.uid(), blocked_profile_id));

DROP POLICY IF EXISTS "Enable all access for user_reports" ON public.user_reports;
CREATE POLICY "Users can insert own reports" ON public.user_reports
  FOR INSERT TO authenticated
  WITH CHECK (private.owns_profile(auth.uid(), reporter_profile_id));
CREATE POLICY "Master admin manages user reports" ON public.user_reports
  FOR ALL TO authenticated
  USING (private.is_master_admin(auth.uid()))
  WITH CHECK (private.is_master_admin(auth.uid()));

-- ============================================================================
-- 9. BIDIRECTIONAL BLOCKS + SERVER-SIDE CONTACT REDACTION IN PEER RPCs
--    (email, phone, contact_person, address returned NULL unless interest='accepted')
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_peer_profile(_id uuid)
RETURNS TABLE(id uuid, user_id uuid, bureau_id uuid, full_name text, dob date, gender text, occupation text, salary numeric, salary_currency text, native_place text, current_place text, community text, partner_preferences text, email text, phone text, cover_image_path text, approved_at timestamptz, created_at timestamptz, bureau_name text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
#variable_conflict use_column
BEGIN
  RETURN QUERY
  WITH me AS (
    SELECT p2.id AS my_profile_id, p2.community_id, p2.community, p2.bureau_id, p2.gender
    FROM public.profiles p2
    WHERE p2.user_id = auth.uid() AND p2.status = 'approved'
    LIMIT 1
  )
  SELECT p.id, p.user_id, p.bureau_id, p.full_name, p.dob, p.gender::text, p.occupation, p.salary, p.salary_currency,
         p.native_place, p.current_place, p.community, p.partner_preferences,
         CASE WHEN private.has_accepted_interest(me.my_profile_id, p.id) THEN p.email ELSE NULL END,
         CASE WHEN private.has_accepted_interest(me.my_profile_id, p.id) THEN p.phone ELSE NULL END,
         p.cover_image_path, p.approved_at, p.created_at,
         b.name AS bureau_name
  FROM public.profiles p
  JOIN me ON true
  LEFT JOIN public.bureaus b ON b.id = p.bureau_id
  WHERE p.id = _id
    AND p.status = 'approved'
    AND NOT private.is_blocked_pair(me.my_profile_id, p.id)
    AND (
      p.bureau_id = me.bureau_id
      OR (
        p.allow_cross_bureau IS NOT FALSE
        AND (
          b.serves_all_communities = true
          OR me.community_id IS NULL
          OR EXISTS (
            SELECT 1 FROM public.bureau_communities bc
            WHERE bc.bureau_id = p.bureau_id AND bc.community_id = me.community_id
          )
        )
      )
    )
    AND (
      me.community_id IS NULL
      OR p.community_id = me.community_id
      OR (me.community IS NOT NULL AND p.community IS NOT NULL AND LOWER(p.community) = LOWER(me.community))
    )
  LIMIT 1;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_peer_profile_full(_id uuid)
RETURNS TABLE(id uuid, user_id uuid, bureau_id uuid, full_name text, dob date, gender text, height text, education text, college text, occupation text, employer text, salary numeric, salary_currency text, native_place text, current_place text, community text, community_other text, partner_preferences text, email text, phone text, cover_image_path text, approved_at timestamptz, created_at timestamptz, bureau_name text, father_name text, father_occupation text, mother_name text, mother_occupation text, siblings_count integer, siblings jsonb, brothers text, sisters text, family_values text, family_status text, time_of_birth text, place_of_birth text, marital_status text, complexion text, blood_group text, diet text, languages text, about_me text, religion text, gotra text, rashi text, nakshatra text, manglik text, contact_person text, address text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
#variable_conflict use_column
BEGIN
  RETURN QUERY
  WITH me AS (
    SELECT p2.id AS my_profile_id, p2.community_id, p2.community, p2.bureau_id, p2.gender
    FROM public.profiles p2
    WHERE p2.user_id = auth.uid() AND p2.status = 'approved'
    LIMIT 1
  )
  SELECT
    p.id, p.user_id, p.bureau_id, p.full_name, p.dob, p.gender::text, p.height,
    p.education, p.college, p.occupation, p.employer, p.salary, p.salary_currency,
    p.native_place, p.current_place, p.community, p.community_other, p.partner_preferences,
    CASE WHEN private.has_accepted_interest(me.my_profile_id, p.id) THEN p.email ELSE NULL END,
    CASE WHEN private.has_accepted_interest(me.my_profile_id, p.id) THEN p.phone ELSE NULL END,
    p.cover_image_path, p.approved_at, p.created_at,
    b.name AS bureau_name,
    p.father_name, p.father_occupation, p.mother_name, p.mother_occupation,
    p.siblings_count, p.siblings, p.brothers, p.sisters, p.family_values, p.family_status,
    p.time_of_birth, p.place_of_birth, p.marital_status, p.complexion, p.blood_group,
    p.diet, p.languages, p.about_me, p.religion, p.gotra, p.rashi, p.nakshatra, p.manglik,
    CASE WHEN private.has_accepted_interest(me.my_profile_id, p.id) THEN p.contact_person ELSE NULL END,
    CASE WHEN private.has_accepted_interest(me.my_profile_id, p.id) THEN p.address ELSE NULL END
  FROM public.profiles p
  JOIN me ON true
  LEFT JOIN public.bureaus b ON b.id = p.bureau_id
  WHERE p.id = _id
    AND p.status = 'approved'
    AND NOT private.is_blocked_pair(me.my_profile_id, p.id)
    AND (
      p.bureau_id = me.bureau_id
      OR (
        p.allow_cross_bureau IS NOT FALSE
        AND (
          b.serves_all_communities = true
          OR me.community_id IS NULL
          OR EXISTS (
            SELECT 1 FROM public.bureau_communities bc
            WHERE bc.bureau_id = p.bureau_id AND bc.community_id = me.community_id
          )
        )
      )
    )
    AND (
      me.community_id IS NULL
      OR p.community_id = me.community_id
      OR (me.community IS NOT NULL AND p.community IS NOT NULL AND LOWER(p.community) = LOWER(me.community))
    )
  LIMIT 1;
END;
$function$;

CREATE OR REPLACE FUNCTION public.list_favorite_profiles()
RETURNS TABLE(id uuid, bureau_id uuid, full_name text, dob date, gender gender_type, occupation text, salary numeric, salary_currency text, native_place text, current_place text, community text, partner_preferences text, cover_image_path text, image_paths text[], approved_at timestamptz, created_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE
  v_me record;
BEGIN
  SELECT p2.id, p2.bureau_id INTO v_me
  FROM public.profiles p2
  WHERE p2.user_id = auth.uid() AND p2.status = 'approved'
  LIMIT 1;

  IF v_me.id IS NULL THEN RETURN; END IF;

  RETURN QUERY
  SELECT p.id, p.bureau_id, p.full_name, p.dob, p.gender, p.occupation, p.salary, p.salary_currency,
         p.native_place, p.current_place, p.community, p.partner_preferences,
         p.cover_image_path,
         COALESCE(ARRAY(SELECT pi.storage_path FROM public.profile_images pi WHERE pi.profile_id = p.id ORDER BY pi.sort_order ASC), ARRAY[]::text[]),
         p.approved_at, p.created_at
  FROM public.profiles p
  JOIN public.favorites f ON f.profile_id = p.id
  WHERE f.user_id = auth.uid()
    AND p.status = 'approved'
    AND (p.bureau_id = v_me.bureau_id OR COALESCE(p.allow_cross_bureau, true) = true)
    AND NOT private.is_blocked_pair(v_me.id, p.id);
END;
$function$;

-- ============================================================================
-- 10. NEW RPCs TO FIX Interests, Who Viewed My Profile & Chats N+1
-- ============================================================================
CREATE OR REPLACE FUNCTION public.list_my_interests()
RETURNS TABLE(
  interest_id uuid,
  status text,
  created_at timestamptz,
  updated_at timestamptz,
  direction text,
  peer_id uuid,
  peer_full_name text,
  peer_dob date,
  peer_occupation text,
  peer_current_place text,
  peer_native_place text,
  peer_community text,
  peer_cover_image_path text,
  peer_bureau_name text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_my_id uuid;
BEGIN
  SELECT p.id INTO v_my_id
  FROM public.profiles p
  WHERE p.user_id = auth.uid() AND p.status = 'approved'
  LIMIT 1;
  IF v_my_id IS NULL THEN RETURN; END IF;

  RETURN QUERY
  SELECT
    i.id,
    i.status::text,
    i.created_at,
    i.updated_at,
    CASE WHEN i.sender_profile_id = v_my_id THEN 'sent' ELSE 'received' END,
    peer.id,
    peer.full_name,
    peer.dob,
    peer.occupation,
    peer.current_place,
    peer.native_place,
    peer.community,
    peer.cover_image_path,
    COALESCE(b.name, 'ManaPelli Bureau')
  FROM public.interests i
  JOIN public.profiles peer
    ON peer.id = CASE WHEN i.sender_profile_id = v_my_id THEN i.receiver_profile_id ELSE i.sender_profile_id END
  LEFT JOIN public.bureaus b ON b.id = peer.bureau_id
  WHERE (i.sender_profile_id = v_my_id OR i.receiver_profile_id = v_my_id)
    AND peer.status = 'approved'
    AND NOT private.is_blocked_pair(v_my_id, peer.id)
  ORDER BY i.updated_at DESC NULLS LAST, i.created_at DESC;
END;
$function$;
REVOKE ALL ON FUNCTION public.list_my_interests() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_my_interests() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.list_profile_views()
RETURNS TABLE(
  view_id uuid,
  viewed_at timestamptz,
  viewer_id uuid,
  viewer_full_name text,
  viewer_dob date,
  viewer_occupation text,
  viewer_current_place text,
  viewer_native_place text,
  viewer_community text,
  viewer_cover_image_path text,
  viewer_bureau_name text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_my_id uuid;
BEGIN
  SELECT p.id INTO v_my_id
  FROM public.profiles p
  WHERE p.user_id = auth.uid() AND p.status = 'approved'
  LIMIT 1;
  IF v_my_id IS NULL THEN RETURN; END IF;

  RETURN QUERY
  SELECT DISTINCT ON (pv.viewer_profile_id)
    pv.id,
    pv.viewed_at,
    v.id,
    v.full_name,
    v.dob,
    v.occupation,
    v.current_place,
    v.native_place,
    v.community,
    v.cover_image_path,
    COALESCE(b.name, 'ManaPelli Bureau')
  FROM public.profile_views pv
  JOIN public.profiles v ON v.id = pv.viewer_profile_id
  LEFT JOIN public.bureaus b ON b.id = v.bureau_id
  WHERE pv.viewed_profile_id = v_my_id
    AND pv.viewer_profile_id <> v_my_id
    AND v.status = 'approved'
    AND NOT private.is_blocked_pair(v_my_id, v.id)
  ORDER BY pv.viewer_profile_id, pv.viewed_at DESC;
END;
$function$;
REVOKE ALL ON FUNCTION public.list_profile_views() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_profile_views() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.list_my_conversations()
RETURNS TABLE(
  peer_id uuid,
  peer_full_name text,
  peer_gender text,
  peer_occupation text,
  peer_cover_image_path text,
  peer_bureau_name text,
  last_message_text text,
  last_message_at timestamptz,
  last_message_is_mine boolean,
  unread_count bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_my_id uuid;
BEGIN
  SELECT p.id INTO v_my_id
  FROM public.profiles p
  WHERE p.user_id = auth.uid() AND p.status = 'approved'
  LIMIT 1;
  IF v_my_id IS NULL THEN RETURN; END IF;

  RETURN QUERY
  WITH conv AS (
    SELECT
      CASE WHEN m.sender_profile_id = v_my_id THEN m.receiver_profile_id ELSE m.sender_profile_id END AS other_id,
      m.message,
      m.created_at,
      (m.sender_profile_id = v_my_id) AS is_mine,
      (m.receiver_profile_id = v_my_id AND m.is_read = false) AS is_unread
    FROM public.messages m
    WHERE m.sender_profile_id = v_my_id OR m.receiver_profile_id = v_my_id
  ),
  latest AS (
    SELECT DISTINCT ON (other_id)
      other_id, message, created_at, is_mine
    FROM conv
    ORDER BY other_id, created_at DESC
  ),
  unreads AS (
    SELECT other_id, COUNT(*)::bigint AS cnt
    FROM conv
    WHERE is_unread
    GROUP BY other_id
  )
  SELECT
    peer.id,
    peer.full_name,
    peer.gender::text,
    peer.occupation,
    peer.cover_image_path,
    COALESCE(b.name, 'ManaPelli Bureau'),
    l.message,
    l.created_at,
    l.is_mine,
    COALESCE(u.cnt, 0)::bigint
  FROM latest l
  JOIN public.profiles peer ON peer.id = l.other_id
  LEFT JOIN public.bureaus b ON b.id = peer.bureau_id
  LEFT JOIN unreads u ON u.other_id = l.other_id
  WHERE peer.status = 'approved'
    AND NOT private.is_blocked_pair(v_my_id, peer.id)
  ORDER BY l.created_at DESC;
END;
$function$;
REVOKE ALL ON FUNCTION public.list_my_conversations() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_my_conversations() TO authenticated, service_role;

-- ============================================================================
-- 11. PRIVATE profile-images BUCKET + FILE SIZE & MIME LIMITS
-- ============================================================================
UPDATE storage.buckets
SET public = false,
    file_size_limit = 8388608,
    allowed_mime_types = ARRAY['image/jpeg','image/png','image/webp','image/gif','image/heic','image/heif']
WHERE id = 'profile-images';

UPDATE storage.buckets
SET file_size_limit = 8388608,
    allowed_mime_types = ARRAY['image/jpeg','image/png','image/webp','image/gif','image/heic','image/heif']
WHERE id IN ('bureau-logos', 'vendor-images');

DROP POLICY IF EXISTS "public read profile-images" ON storage.objects;
DROP POLICY IF EXISTS "cross bureau approved peers read images" ON storage.objects;

CREATE POLICY "cross bureau approved peers read images" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'profile-images'
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id::text = ANY (string_to_array(objects.name, '/'))
        AND p.status = 'approved'
        AND COALESCE(p.allow_cross_bureau, true) = true
        AND EXISTS (
          SELECT 1 FROM public.profiles me
          WHERE me.user_id = auth.uid() AND me.status = 'approved'
            AND NOT private.is_blocked_pair(me.id, p.id)
        )
    )
  );

-- ============================================================================
-- 12. BACKFILL auth.identities FOR THE 4 BROKEN auth.users ROWS (safe & idempotent)
-- ============================================================================
INSERT INTO auth.identities (id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at)
SELECT
  gen_random_uuid(),
  u.id,
  jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true, 'phone_verified', false),
  'email',
  u.id::text,
  now(),
  COALESCE(u.created_at, now()),
  now()
FROM auth.users u
WHERE u.email IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM auth.identities i WHERE i.user_id = u.id);

COMMIT;
