import re
import logging
from typing import List, Optional, Dict, Any
from pydantic import BaseModel
from app.ml.extractors.base import get_nlp
from app.ml.extractors.dates import DateExtractor

logger = logging.getLogger(__name__)

# Predefined Strict Schema ensures the downstream database never receives mismatched types
class EducationRecord(BaseModel):
    degree_level: Optional[str] = None  # Normalized: "Bachelor", "Master", "PhD", "Associate", "High School"
    major: Optional[str] = None
    institution: Optional[str] = None
    gpa: Optional[str] = None          # String to handle formats like "3.8/4.0", "9.2 CGPA", or "85%"
    graduation_year: Optional[str] = None
    is_ongoing: bool = False
    is_dropout: bool = False
    raw_text: str


class EducationExtractor:
    """
    Extracts structured education records from resume text, handling massive edge cases
    including missing GPAs, varying nomenclature, and dropped-out statuses.
    """
    def __init__(self):
        self.nlp = get_nlp()
        self.date_extractor = DateExtractor()
        
        # Regex mappings for Degree Level Normalization
        # Prevents database mismatch by mapping "BSc", "B.S.", "Bachelor of Science" -> "Bachelor"
        # We use (?:\b|\s|$) at the end instead of \b to match punctuation correctly
        self.degree_patterns = {
            "PhD": r'\b(PhD|Ph\.D\.|Doctorate|Doctor of Philosophy|M\.D\.|DPhil|Postdoc|Postdoctoral|J\.D\.)(?:\b|\s|$)',
            "Master": r'\b(Master(?:s|\'s)?|M\.S\.|M\.A\.|MBA|MSc|M\.Sc\.|MTech|M\.E\.|LLM)(?:\b|\s|$)',
            "Bachelor": r'\b(Bachelor(?:s|\'s)?|B\.S\.|B\.A\.|BSc|B\.Sc\.|BTech|B\.E\.|BBA|BFA|LLB)(?:\b|\s|$)',
            "Associate": r'\b(Associate(?:s|\'s)?|A\.S\.|A\.A\.|A\.A\.S\.)(?:\b|\s|$)',
            "High School": r'\b(High School|H\.S\.|GED|Diploma)(?:\b|\s|$)'
        }
        
        # Regex for GPA (handles "3.8", "3.8/4.0", "3.8 / 4.0", "85%", "CGPA: 9.2")
        self.gpa_pattern = re.compile(
            r'\b(?:GPA|C\.G\.P\.A|CGPA|Grade)[\s:=-]*([0-9]{1,2}(?:\.\d{1,2})?(?:\s*/\s*[0-9]{1,2}(?:\.\d{1,2})?)?%?)\b',
            re.IGNORECASE
        )
        
        # Status indicators
        self.ongoing_pattern = re.compile(r'\b(expected|present|current|currently|pursuing|in progress)\b', re.IGNORECASE)
        self.dropout_pattern = re.compile(r'\b(incomplete|dropped out|transferred|withdrew|did not complete)\b', re.IGNORECASE)
        
        # Graduation Year (looks for 4 digit years starting with 19 or 20)
        self.year_pattern = re.compile(r'\b(19\d{2}|20\d{2})\b')

    def extract(self, text: str) -> List[Dict[str, Any]]:
        """
        Processes an education block and returns a strictly typed list of dictionaries.
        """
        if not text or not str(text).strip():
            return []
            
        # Rough heuristic to split different degrees: double newlines.
        # Cleaned text segmenter usually isolates entries well.
        chunks = re.split(r'\n\s*\n', text.strip())
        
        records = []
        for chunk in chunks:
            chunk = chunk.strip()
            if not chunk:
                continue
                
            record = self._parse_chunk(chunk)
            
            # Anti-hallucination check: Only append if we found evidence of education 
            # (Degree level, GPA, a Year, or obvious keywords)
            if record.degree_level or record.gpa or record.graduation_year or "university" in chunk.lower() or "college" in chunk.lower():
                records.append(record.model_dump())
                
        return records

    def _parse_chunk(self, text: str) -> EducationRecord:
        """Parses a single education entry (e.g., one University block)."""
        degree_level = None
        
        # 1. Normalize Degree Level
        for level, pattern in self.degree_patterns.items():
            if re.search(pattern, text, re.IGNORECASE):
                degree_level = level
                break
                
        # 2. Extract GPA gracefully
        gpa_match = self.gpa_pattern.search(text)
        gpa = gpa_match.group(1).strip() if gpa_match else None
        
        # 3. Detect Graduation Year
        date_info = self.date_extractor.extract_experience(text)
        grad_year = None
        
        if date_info["ranges"]:
            last_range = date_info["ranges"][-1]
            raw_end = last_range.get("raw_end", "")
            year_match = self.year_pattern.search(raw_end)
            if year_match:
                grad_year = year_match.group(1)
        
        # Fallback year extraction if date range failed (e.g. "Class of 2021")
        if not grad_year:
            years = self.year_pattern.findall(text)
            if years:
                grad_year = years[-1] 
                
        # 4. Handle Status Flags (Ongoing / Dropouts)
        # Checks if regex matches "Expected" or if the DateExtractor found "Present"
        is_ongoing = bool(self.ongoing_pattern.search(text)) or (
            bool(date_info["ranges"]) and date_info["ranges"][-1].get("raw_end", "").lower() in self.date_extractor.ongoing_keywords
        )
        is_dropout = bool(self.dropout_pattern.search(text))
        
        # 5. spaCy Named Entity Recognition for Institution
        institution = None
        if self.nlp:
            doc = self.nlp(text)
            orgs = [ent.text for ent in doc.ents if ent.label_ == "ORG"]
            if orgs:
                # Heuristic: First organization listed in an education block is usually the school
                institution = orgs[0]
                
        return EducationRecord(
            degree_level=degree_level,
            major=None, # Explicit major extraction requires complex NLP beyond this phase
            institution=institution,
            gpa=gpa,
            graduation_year=grad_year,
            is_ongoing=is_ongoing,
            is_dropout=is_dropout,
            raw_text=text
        )
