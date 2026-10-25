import re
import logging
from typing import Dict, Any, List
from app.ml.utils.cleaner import TextCleaner
from app.ml.extractors.skills import SkillExtractor
from app.ml.schemas.job_description import ParsedJDSchema, JDContactSchema, JDExperienceSchema, JDEducationSchema

logger = logging.getLogger(__name__)

class JobDescriptionParser:
    """
    Parses a Job Description into a structured schema that perfectly mirrors the candidate schema.
    Uses heuristic segmentation and Regex for Knockout filters (Experience, Degree).
    """
    
    def __init__(self):
        self.cleaner = TextCleaner()
        self.skill_extractor = SkillExtractor()
        
    def segment_jd(self, text: str) -> Dict[str, str]:
        """
        Splits the JD into 'Responsibilities' and 'Requirements'.
        """
        sections = {
            "responsibilities": "",
            "requirements": "",
            "full_text": text
        }
        
        # Super simple heuristic based on common JD keywords
        lines = text.split('\n')
        current_section = "full_text"
        
        resp_keywords = ['responsibilities', 'what you will do', 'duties', 'role']
        req_keywords = ['requirements', 'qualifications', 'what you need', 'skills']
        
        for line in lines:
            lower_line = line.strip().lower()
            
            # Check for inline or block headers
            matched_resp = any(lower_line.startswith(k) or (k in lower_line and len(lower_line) < 40) for k in resp_keywords)
            matched_req = any(lower_line.startswith(k) or (k in lower_line and len(lower_line) < 40) for k in req_keywords)
            
            if matched_resp:
                current_section = "responsibilities"
                # If it's an inline header (e.g. "Responsibilities: Do X and Y"), don't skip the line!
                if len(lower_line) > 40:
                    sections[current_section] += line + "\n"
                continue
            elif matched_req:
                current_section = "requirements"
                if len(lower_line) > 40:
                    sections[current_section] += line + "\n"
                continue
                
            if current_section in ["responsibilities", "requirements"]:
                sections[current_section] += line + "\n"
                
        return sections

    def extract_years_of_experience(self, text: str) -> int:
        """
        Extracts minimum years of experience using Regex.
        e.g. '5+ years of experience', 'Minimum 3 years', '3-5 years'
        """
        # Matches: "3-5 years", "3 to 5 years", "4 years experience"
        pattern = re.compile(r'(\d+)\+?\s*(?:-|to|–)\s*\d*\s*years?|(\d+)\+?\s*years?', re.IGNORECASE)
        matches = pattern.findall(text)
        if matches:
            for m in matches:
                # m is a tuple of groups: (group1, group2). One of them will have the number.
                num_str = m[0] if m[0] else m[1]
                if num_str:
                    return int(num_str)
        return 0

    def extract_degrees(self, text: str) -> Dict[str, str]:
        """
        Extracts degrees required, distinguishing between mandatory and preferred.
        """
        result = {"mandatory_degree": "", "preferred_degree": ""}
        
        # Helper to find degree and check context
        def check_degree(pattern, degree_name):
            match = re.search(pattern, text, re.IGNORECASE)
            if match:
                # Check 40 characters around the match for "preferred", "bonus", "plus"
                start = max(0, match.start() - 40)
                end = min(len(text), match.end() + 40)
                context = text[start:end].lower()
                
                if any(w in context for w in ["prefer", "bonus", "plus", "nice to have"]):
                    if not result["preferred_degree"]:
                        result["preferred_degree"] = degree_name
                else:
                    # Overwrite to the lowest degree found (since we check in descending order)
                    result["mandatory_degree"] = degree_name
                return True
            return False

        # Check in order of highest degree first
        check_degree(r'\b(phd|ph\.d|doctorate)\b', "PhD")
        # Ensure 'ms' doesn't match 'MS Word/Excel/Office' etc.
        check_degree(r'\b(master|m\.s\.|mba|msc|m\.a\.)\b|\bms\b(?!\s+(word|excel|office|powerpoint|windows|sql|access|project))', "Master")
        check_degree(r'\b(bachelor|bs|b\.s\.|ba|b\.a\.|undergrad|undergraduate)\b', "Bachelor")
        check_degree(r'\b(intermediate|high school|diploma|associate)\b', "High School")
        
        return result

    def parse(self, raw_text: str) -> str:
        """
        Parses the full JD and returns the JSON representation.
        """
        clean_text = self.cleaner.clean(raw_text)
        sections = self.segment_jd(clean_text)
        
        # 1. Extract Skills using Taxonomy
        # We pass the full JD text to the SkillExtractor to catch all skills
        extracted_skills = self.skill_extractor.extract({"full_text": sections["full_text"]})
        skills_list = extracted_skills.get("flat_skills", [])
        
        # Removed Explicit Skill Extraction Override because we now inject modern skills 
        # into the taxonomy directly, avoiding greedy/garbage extraction.
        
        # 2. Extract Knockout Criteria (from the entire text to avoid blindspots)
        min_years = self.extract_years_of_experience(sections["full_text"])
        degrees = self.extract_degrees(sections["full_text"])
        
        # 3. Create the Schema
        # Note: We put the "responsibilities" in the experience description block 
        # so Sentence-BERT can match against it.
        jd_exp = JDExperienceSchema(
            description=sections["responsibilities"].strip()
        )
        
        jd_schema = ParsedJDSchema(
            skills=skills_list,
            experience=[jd_exp] if jd_exp.description else [],
            minimum_years_experience=min_years,
            mandatory_degree=degrees.get("mandatory_degree", ""),
            preferred_degree=degrees.get("preferred_degree", "")
        )
        
        return jd_schema.model_dump_json(indent=2)
