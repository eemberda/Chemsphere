-- Add super_admin role support
-- Update the role constraint in the users table to include 'super_admin'

ALTER TABLE public.users
DROP CONSTRAINT users_role_check;

ALTER TABLE public.users
ADD CONSTRAINT users_role_check CHECK (role IN ('admin', 'user', 'super_admin'));
