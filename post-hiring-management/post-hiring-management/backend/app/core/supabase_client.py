"""
Supabase client factory.

Provides two clients:
  • `get_supabase_client()`  – uses the **anon key** (respects RLS).
  • `get_supabase_admin()`  – uses the **service-role key** (bypasses RLS).

Both are lazily initialised singletons so the connection is reused
across the lifetime of the process.
"""

from functools import lru_cache

from supabase import Client, create_client

from .config import settings


@lru_cache(maxsize=1)
def get_supabase_client() -> Client:
    """Return a Supabase client using the **anon (public) key**.

    This client honours Row-Level Security policies — use it for
    any request scoped to an authenticated end-user.
    """
    return create_client(settings.supabase_url, settings.supabase_key)


@lru_cache(maxsize=1)
def get_supabase_admin() -> Client:
    """Return a Supabase client using the **service-role key**.

    This client **bypasses** RLS — use it only for server-side
    administrative operations (e.g. background jobs, migrations).
    """
    return create_client(settings.supabase_url, settings.supabase_service_role_key)
