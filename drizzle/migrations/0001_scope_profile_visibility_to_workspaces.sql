DROP POLICY IF EXISTS "Users can view all profiles" ON public.profiles;

CREATE POLICY "Users can view own and workspace teammate profiles"
ON public.profiles
FOR SELECT
TO authenticated
USING (
  user_id = (select auth.uid())
  OR EXISTS (
    SELECT 1
    FROM public.workspace_members AS profile_member
    JOIN public.workspace_members AS viewer_member
      ON viewer_member.workspace_id = profile_member.workspace_id
    WHERE profile_member.user_id = profiles.user_id
      AND viewer_member.user_id = (select auth.uid())
  )
);

CREATE INDEX IF NOT EXISTS workspace_members_user_id_workspace_id_idx
ON public.workspace_members (user_id, workspace_id);