import re
import logging
from datetime import datetime
from typing import Dict, Any, Optional

logger = logging.getLogger(__name__)

# Safely import dateparser. Since it wasn't in the original Prompt 1 requirements, 
# we degrade gracefully if it's not installed.
try:
    import dateparser
    DATEPARSER_AVAILABLE = True
except ImportError:
    DATEPARSER_AVAILABLE = False
    logger.warning("dateparser library not found. Falling back to basic regex date parsing. Run 'pip install dateparser' for maximum robustness (handles 'Winter 2019', etc.).")

class DateExtractor:
    """
    Extracts varying date ranges from text, safely parses them into datetime objects,
    and calculates duration in months to sum up 'Total Years of Experience'.
    """
    def __init__(self):
        # Robust regex capturing standard resume date range formats
        # e.g., "Jan 2020 - Present", "01/2019 to 05/2021", "2018-2020", "Winter 2019 – Now"
        self.date_range_pattern = re.compile(
            r'((?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?|Winter|Spring|Summer|Fall)\s*(?:,?\s*)?\d{2,4}|\b\d{1,2}/\d{2,4}\b|\b\d{4}\b)'
            r'\s*(?:-|–|to|until)\s*'
            r'((?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?|Winter|Spring|Summer|Fall)\s*(?:,?\s*)?\d{2,4}|\b\d{1,2}/\d{2,4}\b|\b\d{4}\b|present|current|now|till date|to date)',
            re.IGNORECASE
        )
        
        self.ongoing_keywords = {'present', 'current', 'now', 'till date', 'to date'}

    def parse_date(self, date_str: str) -> Optional[datetime]:
        """
        Parses a single date string into a datetime object.
        Gracefully handles ongoing statuses by returning the current datetime.
        """
        if not date_str:
            return None
            
        date_str = date_str.strip().lower()
        if date_str in self.ongoing_keywords:
            return datetime.now()
            
        if DATEPARSER_AVAILABLE:
            # Dateparser excels at edge cases like 'Winter 2019' or '01-20'
            parsed = dateparser.parse(date_str)
            if parsed:
                return parsed
                
        # Fallback manual parsing if dateparser is missing
        formats_to_try = [
            "%b %Y", "%B %Y", "%m/%Y", "%m/%y", "%Y",
            "%b, %Y", "%B, %Y"
        ]
        
        # Crude fallback for seasons if dateparser isn't available
        date_str_clean = date_str.replace("winter", "jan").replace("spring", "apr").replace("summer", "jul").replace("fall", "oct")
        
        for fmt in formats_to_try:
            try:
                # Basic strptime attempt
                return datetime.strptime(date_str_clean.title(), fmt)
            except ValueError:
                continue
                
        return None

    def extract_experience(self, text: str) -> Dict[str, Any]:
        """
        Scans a text block (like the Experience section), extracts all date ranges,
        calculates the total duration in months, and returns the total years of experience.
        Gracefully returns 0 if dates are completely missing, preventing downstream ML crashes.
        """
        if not text or not str(text).strip():
            return {"total_months": 0, "total_years": 0.0, "ranges": []}
            
        matches = self.date_range_pattern.findall(text)
        
        total_months = 0
        extracted_ranges = []
        
        for start_str, end_str in matches:
            start_date = self.parse_date(start_str)
            end_date = self.parse_date(end_str)
            
            if start_date and end_date:
                # Handle weird formatting where end might precede start
                if start_date > end_date:
                    start_date, end_date = end_date, start_date
                    
                # Calculate duration in months (using average month length)
                delta = end_date - start_date
                months = round(delta.days / 30.44)
                total_months += months
                
                extracted_ranges.append({
                    "raw_start": start_str.strip(),
                    "raw_end": end_str.strip(),
                    "duration_months": months
                })
            else:
                logger.warning(f"Could not fully parse date range: '{start_str}' to '{end_str}'")
                extracted_ranges.append({
                    "raw_start": start_str.strip(),
                    "raw_end": end_str.strip(),
                    "duration_months": 0
                })
                
        total_years = round(total_months / 12.0, 2)
        
        return {
            "total_months": total_months,
            "total_years": total_years,
            "ranges": extracted_ranges
        }
