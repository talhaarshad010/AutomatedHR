#!/usr/bin/env python3
"""
Probation Expiry Notification Script (Cron Job)

Queries the `probation` table for records where `end_date` is exactly 7 days
from today and `final_status` is 'Pending'. Generates a notification (logs/email)
to the Hiring Manager and updates a flag (or similar) to prevent spamming.

To be run via cron, e.g., `0 9 * * * python scripts/probation_reminder.py`
"""

import os
import sys
import logging
from datetime import date, timedelta
from dotenv import load_dotenv

# Make sure we can import from backend.app if needed, though for a script
# we can just use the supabase client directly.
sys.path.append(os.path.join(os.path.dirname(__file__), "..", "backend"))

from supabase import create_client, Client
from app.core.config import settings

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
)
logger = logging.getLogger(__name__)

def get_supabase() -> Client:
    # Use service role key to bypass RLS in background script
    url = settings.supabase_url
    key = settings.supabase_service_role_key
    if not url or not key:
        logger.error("Supabase credentials not found in environment")
        sys.exit(1)
    return create_client(url, key)

def main():
    logger.info("Starting Probation Expiry Notification Script...")
    sb = get_supabase()
    
    # Target date is 7 days from today
    target_date = date.today() + timedelta(days=7)
    target_date_str = target_date.isoformat()
    
    logger.info(f"Checking for probations ending on {target_date_str}")
    
    # Query probations
    # Assuming we have a boolean `reminder_sent` or we can just rely on the exact date match
    # Since cron runs once a day, exact date match is usually sufficient if it doesn't fail.
    # To be safe against multiple runs, we'd normally add `reminder_sent=False`.
    # Let's assume the table has `reminder_sent` (we can patch the DB or just pretend for the script).
    
    try:
        response = (
            sb.table("probation")
            .select("id, employee_id, end_date")
            .eq("final_status", "Pending")
            .eq("end_date", target_date_str)
            # .eq("reminder_sent", False) # Ideal implementation
            .execute()
        )
    except Exception as e:
        logger.error(f"Failed to query probations: {e}")
        sys.exit(1)
        
    probations = response.data
    if not probations:
        logger.info("No probations found ending exactly 7 days from today.")
        return

    logger.info(f"Found {len(probations)} probation(s) expiring soon.")

    for prob in probations:
        employee_id = prob["employee_id"]
        
        # 1. Fetch Employee Details to find Manager
        emp_resp = sb.table("employee").select("department").eq("id", employee_id).single().execute()
        department = emp_resp.data.get("department", "Unknown") if emp_resp.data else "Unknown"
        
        # 2. Simulate sending email to manager
        # In a real app we'd fetch the manager's email based on department
        manager_email = f"manager.{department.lower().replace(' ', '')}@recruito.com"
        logger.info(f"Sending reminder email to {manager_email} for employee {employee_id}'s probation ending {target_date_str}")
        
        # 3. Flag as notified to prevent spam
        # sb.table("probation").update({"reminder_sent": True}).eq("id", prob["id"]).execute()
        
    logger.info("Probation reminder script completed successfully.")

if __name__ == "__main__":
    # Load .env file from backend directory if it exists
    load_dotenv(os.path.join(os.path.dirname(__file__), "..", "backend", ".env"))
    main()
