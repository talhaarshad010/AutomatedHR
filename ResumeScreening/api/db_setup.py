import os
import sqlite3
import json
import logging
from typing import Dict, Any, Optional

logger = logging.getLogger(__name__)

class ActiveLearningDB:
    """
    Manages the 'audit_logs' table for tracking Human-in-the-Loop overrides.
    Uses Supabase (PostgreSQL) if configured, otherwise falls back to local SQLite.
    """
    
    def __init__(self, db_path: str = "recruito_active_learning.db"):
        self.supabase_url = os.getenv("SUPABASE_URL")
        self.supabase_key = os.getenv("SUPABASE_KEY")
        self.db_path = db_path
        
        self.use_supabase = bool(self.supabase_url and self.supabase_key)
        
        if self.use_supabase:
            try:
                from supabase import create_client, Client
                self.supabase: Client = create_client(self.supabase_url, self.supabase_key)
                logger.info("Connected to Supabase (Production Active Learning DB)")
            except ImportError:
                logger.warning("Supabase Python library not installed. Falling back to SQLite.")
                self.use_supabase = False
                self._init_sqlite()
            except Exception as e:
                logger.error(f"Failed to connect to Supabase: {e}. Falling back to SQLite.")
                self.use_supabase = False
                self._init_sqlite()
        else:
            logger.info("Using SQLite (Local Active Learning DB)")
            self._init_sqlite()
            
    def _init_sqlite(self):
        """Initializes the local SQLite database schema if it doesn't exist."""
        try:
            conn = sqlite3.connect(self.db_path)
            cursor = conn.cursor()
            
            cursor.execute('''
                CREATE TABLE IF NOT EXISTS audit_logs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    application_id TEXT NOT NULL,
                    original_ai_score REAL NOT NULL,
                    human_override_score REAL NOT NULL,
                    score_delta REAL NOT NULL,
                    corrected_features TEXT NOT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            ''')
            conn.commit()
            conn.close()
        except Exception as e:
            logger.error(f"Failed to initialize SQLite database: {e}")

    def log_override(self, 
                     application_id: str, 
                     original_ai_score: float, 
                     human_override_score: float, 
                     corrected_features: Dict[str, Any]) -> bool:
        """
        Logs a human override to the active learning database.
        
        Args:
            application_id (str): Unique identifier for the application/candidate
            original_ai_score (float): The initial score given by ScoreCalculator
            human_override_score (float): The final score chosen by the recruiter
            corrected_features (Dict): JSON mapping of what specific features were manually changed
        """
        score_delta = round(human_override_score - original_ai_score, 2)
        features_json = json.dumps(corrected_features)
        
        if self.use_supabase:
            try:
                data, count = self.supabase.table("audit_logs").insert({
                    "application_id": application_id,
                    "original_ai_score": original_ai_score,
                    "human_override_score": human_override_score,
                    "score_delta": score_delta,
                    "corrected_features": features_json
                }).execute()
                logger.info(f"Successfully logged override to Supabase for {application_id}")
                return True
            except Exception as e:
                logger.error(f"Supabase insertion failed: {e}")
                return False
        else:
            try:
                conn = sqlite3.connect(self.db_path)
                cursor = conn.cursor()
                cursor.execute('''
                    INSERT INTO audit_logs 
                    (application_id, original_ai_score, human_override_score, score_delta, corrected_features)
                    VALUES (?, ?, ?, ?, ?)
                ''', (application_id, original_ai_score, human_override_score, score_delta, features_json))
                conn.commit()
                conn.close()
                logger.info(f"Successfully logged override to SQLite for {application_id}")
                return True
            except Exception as e:
                logger.error(f"SQLite insertion failed: {e}")
                return False
                
    def fetch_logs(self, limit: int = 100) -> list:
        """Helper function to fetch recent logs for verification/analysis."""
        if self.use_supabase:
            try:
                response = self.supabase.table("audit_logs").select("*").order("created_at", desc=True).limit(limit).execute()
                return response.data
            except Exception as e:
                logger.error(f"Supabase fetch failed: {e}")
                return []
        else:
            try:
                conn = sqlite3.connect(self.db_path)
                conn.row_factory = sqlite3.Row
                cursor = conn.cursor()
                cursor.execute('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ?', (limit,))
                rows = [dict(row) for row in cursor.fetchall()]
                conn.close()
                return rows
            except Exception as e:
                logger.error(f"SQLite fetch failed: {e}")
                return []
