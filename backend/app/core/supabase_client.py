"""
Supabase client factory.

Provides two clients:
  • `get_supabase_client()`  – uses the **anon key** (respects RLS).
  • `get_supabase_admin()`  – uses the **service-role key** (bypasses RLS).

Clients are created once per thread: the underlying HTTP/2 connection is not
thread-safe, and sharing it between request handlers and background scoring
fails with "Resource temporarily unavailable".
"""

import threading

from supabase import Client, create_client

from .config import settings

_local = threading.local()


def get_supabase_client() -> Client:
    """Return a Supabase client using the **anon (public) key**.

    This client honours Row-Level Security policies — use it for
    any request scoped to an authenticated end-user.
    """
    if not hasattr(_local, "client"):
        _local.client = create_client(settings.supabase_url, settings.supabase_key)
    return _local.client


def get_supabase_admin() -> Client:
    """Return a Supabase client using the **service-role key**.

    This client **bypasses** RLS — use it only for server-side
    administrative operations (e.g. background jobs, migrations).
    """
    if not hasattr(_local, "admin"):
        _local.admin = create_client(settings.supabase_url, settings.supabase_service_role_key)
    return _local.admin
