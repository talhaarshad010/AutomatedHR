from typing import Dict, Any, Tuple
from app.ml.schemas.job_description import ParsedJDSchema
import logging

logger = logging.getLogger(__name__)

class KnockoutFilter:
    """
    Implements hard boolean rules to instantly reject candidates 
    who do not meet the minimum non-negotiable JD requirements.
    """
    
    def __init__(self):
        # Degree hierarchy map to evaluate if candidate meets/exceeds requirements
        self.degree_levels = {
            "": 0,
            "High School": 1,
            "Bachelor": 2,
            "Master": 3,
            "PhD": 4
        }
        
    def evaluate(self, candidate_data: Dict[str, Any], jd_schema: ParsedJDSchema) -> Tuple[bool, str]:
        """
        Evaluates the candidate against the JD knockout filters.
        
        Returns:
            Tuple[bool, str]: (knockout_failed, reason_for_failure)
            If knockout_failed is True, the candidate is rejected.
        """
        
        # 1. Degree Check (Hard Knockout)
        mandatory_degree = jd_schema.mandatory_degree or ""
        if mandatory_degree:
            req_level = self.degree_levels.get(mandatory_degree, 0)
            highest_candidate_level = self.calculate_highest_degree(candidate_data)
                        
            if highest_candidate_level < req_level:
                logger.info(f"Knockout: Candidate lacks mandatory degree ({mandatory_degree}).")
                return True, f"Missing mandatory degree: requires {mandatory_degree}."
                
        # 2. Experience Check (Soft Knockout)
        min_years_required = jd_schema.minimum_years_experience or 0
        candidate_years = self.calculate_total_years(candidate_data)
        
        if min_years_required > 0:
            # Dynamic Leverage: 3 months (0.25 years) per year of required experience
            leverage = min_years_required * 0.25
            effective_required_years = min_years_required - leverage
            
            if candidate_years < effective_required_years:
                logger.info(f"Knockout: Candidate has {candidate_years:.1f} years experience, JD requires {min_years_required} (effective: {effective_required_years:.1f}).")
                return True, f"Insufficient experience: requires {min_years_required} years, candidate has {candidate_years:.1f} years."
                
        # Passed all filters
        return False, "Passed"

    def calculate_total_years(self, candidate_data: Dict[str, Any]) -> float:
        candidate_months = 0
        if "experience" in candidate_data and isinstance(candidate_data["experience"], list):
            for exp in candidate_data["experience"]:
                if isinstance(exp, dict) and exp.get("duration_months"):
                    candidate_months += exp.get("duration_months")
        return candidate_months / 12.0
        
    def calculate_highest_degree(self, candidate_data: Dict[str, Any]) -> int:
        highest_candidate_level = 0
        if "education" in candidate_data and isinstance(candidate_data["education"], list):
            for edu in candidate_data["education"]:
                if isinstance(edu, dict):
                    deg = edu.get("degree") or edu.get("major") or edu.get("degree_level") or ""
                    deg_lower = str(deg).lower()
                    
                    if "phd" in deg_lower or "ph.d" in deg_lower or "doctorate" in deg_lower:
                        level = 4
                    elif "master" in deg_lower or "ms " in deg_lower or "m.s." in deg_lower or "mba" in deg_lower:
                        level = 3
                    elif "bachelor" in deg_lower or "bs " in deg_lower or "b.s." in deg_lower or "ba " in deg_lower or "bsc" in deg_lower:
                        level = 2
                    elif "high school" in deg_lower or "intermediate" in deg_lower or "diploma" in deg_lower or "associate" in deg_lower:
                        level = 1
                    else:
                        level = 0
                        
                    logger.info(f"Degree check: {deg} -> level {level}")
                    highest_candidate_level = max(highest_candidate_level, level)
        return highest_candidate_level
