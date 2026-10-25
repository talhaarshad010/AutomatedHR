"""
Role definitions for the Post-Hiring module.

These values must match the `role` string stored in
`auth.users.raw_app_meta_data` within Supabase.  The Supabase
dashboard (or a migration) should set the user's role like:

    UPDATE auth.users
    SET raw_app_meta_data = raw_app_meta_data || '{"role": "hr_admin"}'::jsonb
    WHERE id = '<user-uuid>';
"""

from enum import Enum


class UserRole(str, Enum):
    """Enumeration of all roles recognised by the Post-Hiring module."""

    HR_ADMIN = "hr_admin"
    HIRING_MANAGER = "hiring_manager"
    IT_ADMIN = "it_admin"
    EMPLOYEE = "employee"
    CANDIDATE = "candidate"
