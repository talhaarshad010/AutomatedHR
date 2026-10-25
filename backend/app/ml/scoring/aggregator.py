from typing import Dict, Any
from app.ml.schemas.job_description import ParsedJDSchema
from app.ml.scoring.config import get_scoring_weights
from app.ml.scoring.filters import KnockoutFilter
from app.ml.scoring.overlap import SkillMatcher
from app.ml.scoring.context_match import ContextMatcher
from app.ml.scoring.explainer import ScoreExplainer

class ScoreCalculator:
    """
    Aggregates individual mathematical components into one final weighted applicant score.
    """
    
    def __init__(self, custom_weights: Dict[str, float] = None):
        # We will fetch dynamic weights during calculate() if custom_weights is None
        self.custom_weights = custom_weights
        
        # Initialize internal modules
        self.knockout_filter = KnockoutFilter()
        self.skill_matcher = SkillMatcher()
        self.context_matcher = ContextMatcher()
        self.explainer = ScoreExplainer()

    def calculate(self, candidate_data: Dict[str, Any], jd_schema: ParsedJDSchema) -> Dict[str, Any]:
        """
        Runs the full scoring pipeline for a candidate against a JD.
        
        Returns:
            Dict containing the final score, breakdown, explanation, and knockout status.
        """
        # Calculate Candidate Years (we do this early to fetch dynamic weights)
        candidate_years = self.knockout_filter.calculate_total_years(candidate_data)
        req_years = jd_schema.minimum_years_experience or 0
        
        # Fetch dynamic weights
        is_entry_level = (req_years == 0)
        self.current_weights = self.custom_weights if self.custom_weights else get_scoring_weights(is_entry_level)

        # 1. Hard Filters (Knockout)
        knockout_failed, knockout_reason = self.knockout_filter.evaluate(candidate_data, jd_schema)
        
        # 2. Graph Taxonomy Skill Overlap (0-100) + Zero-Shot Fuzzy Matching
        candidate_skills = candidate_data.get("skills", [])
        raw_text = candidate_data.get("raw_text", "")
        jd_skills = jd_schema.skills
        skill_overlap = self.skill_matcher.calculate_overlap(jd_skills, candidate_skills, raw_text)
        score_skills = skill_overlap["match_percentage"]
        
        # 2.1 Skill Recency Decay
        # Penalize if candidate's most recent experience ended more than 3 years ago
        experiences = candidate_data.get("experience", [])
        if experiences and isinstance(experiences, list):
            try:
                import dateparser
                from datetime import datetime, timezone
                now = datetime.now(timezone.utc)
                latest_date = None
                
                for exp in experiences:
                    # Depending on if experience is a dict or a Pydantic model
                    end_date_str = exp.get("end_date") if isinstance(exp, dict) else getattr(exp, "end_date", None)
                    if end_date_str:
                        if end_date_str.lower() in ['present', 'current']:
                            latest_date = now
                            break
                        parsed = dateparser.parse(end_date_str)
                        if parsed:
                            if parsed.tzinfo is None:
                                parsed = parsed.replace(tzinfo=timezone.utc)
                            if latest_date is None or parsed > latest_date:
                                latest_date = parsed
                                
                if latest_date and latest_date < now:
                    years_since_last_job = (now - latest_date).days / 365.25
                    if years_since_last_job > 3.0:
                        # Apply a 5% penalty for every year beyond 3 years, up to 25% max penalty
                        decay_factor = min(0.25, (years_since_last_job - 3.0) * 0.05)
                        score_skills = score_skills * (1.0 - decay_factor)
            except Exception as e:
                pass # Fail silently if date parsing fails
        
        
        # 3. Semantic Experience Match (0-100)
        score_context = self.context_matcher.evaluate(candidate_data, jd_schema)
        
        # 3.1 Skill-Context Dependency (Cap Semantic Over-Scoring)
        # Prevents candidates with zero technical skills from getting high scores due to vague industry overlap
        if score_skills < 20.0:
            score_context = min(score_context, 20.0)
        elif score_skills < 40.0:
            score_context = min(score_context, 50.0)
        
        # 4. Education Match (0-100)
        score_education = 100.0
        education_substitution = False
        if jd_schema.mandatory_degree:
            req_level = self.knockout_filter.degree_levels.get(jd_schema.mandatory_degree, 0)
            highest_candidate_level = self.knockout_filter.calculate_highest_degree(candidate_data)
            if highest_candidate_level < req_level:
                # Fuzzy Logic: Education Substitution
                if candidate_years >= (req_years + 3.0):
                    score_education = 80.0
                    education_substitution = True
                else:
                    score_education = 0.0

        # 5. Years Experience Match (0-100)
        score_years = 100.0
        if req_years > 0:
            # Dynamic Leverage: 3 months (0.25 years) per year of required experience
            leverage = req_years * 0.25
            effective_req_years = req_years - leverage
            
            if candidate_years >= effective_req_years:
                score_years = 100.0
            else:
                score_years = (candidate_years / effective_req_years) * 100.0
                
        # Fuzzy Logic: Soft Knockout Override
        knockout_override = False
        if knockout_failed:
            if score_skills >= 85.0:
                knockout_failed = False
                knockout_reason = f"Knockout overridden: Exceptional skill match ({score_skills:.1f}%) compensates for deficits."
                knockout_override = True
            elif "Insufficient experience" in knockout_reason:
                knockout_failed = False
                knockout_reason = "Soft Knockout: Insufficient experience penalized in score, but not rejected."
                knockout_override = True

        # 6. Apply Dynamic Weights
        # If the JD does not require a specific criteria (e.g. no skills listed), 
        # we remove its weight and redistribute it proportionally to avoid penalizing the candidate.
        active_weights = {
            "skills": self.current_weights["skills"] if jd_schema.skills else 0.0,
            "experience_context": self.current_weights["experience_context"] if (jd_schema.experience and jd_schema.experience[0].description) else 0.0,
            "years": self.current_weights["years"] if req_years > 0 else 0.0,
            "education": self.current_weights["education"] if jd_schema.mandatory_degree else 0.0
        }
        
        weight_sum = sum(active_weights.values())
        
        if weight_sum > 0:
            normalized_weights = {k: v / weight_sum for k, v in active_weights.items()}
        else:
            # If the JD is completely empty, any candidate is a 100% match.
            normalized_weights = {k: 0.0 for k in active_weights}
            score_skills = 100.0
            score_context = 100.0
            score_years = 100.0
            score_education = 100.0
            normalized_weights["skills"] = 1.0 # arbitrary to give 100%

        weighted_skills = score_skills * normalized_weights["skills"]
        weighted_context = score_context * normalized_weights["experience_context"]
        weighted_years = score_years * normalized_weights["years"]
        weighted_education = score_education * normalized_weights["education"]
        
        final_score = weighted_skills + weighted_context + weighted_years + weighted_education
        
        # Fuzzy Logic: Synergy Multiplier
        synergy_bonus = False
        if score_skills >= 80.0 and score_context >= 80.0:
            final_score = min(100.0, final_score * 1.10)
            synergy_bonus = True
        
        # Assemble Response Payload Breakdown
        breakdown = {
            "skills": {
                "score": round(score_skills, 2),
                "weight": self.current_weights["skills"],
                "matched": skill_overlap["matched_skills"],
                "semantic_matched": skill_overlap.get("semantic_matched_skills", []),
                "missing": skill_overlap["missing_skills"]
            },
            "experience_context": {
                "score": round(score_context, 2),
                "weight": self.current_weights["experience_context"]
            },
            "years_experience": {
                "score": round(score_years, 2),
                "weight": self.current_weights["years"]
            },
            "education": {
                "score": round(score_education, 2),
                "weight": self.current_weights["education"]
            }
        }
        
        knockout = {
            "failed": knockout_failed,
            "reason": knockout_reason
        }
        
        fuzzy_flags = {
            "knockout_override": knockout_override,
            "synergy_bonus": synergy_bonus,
            "education_substitution": education_substitution
        }
        
        # 7. Generate Explainable AI (XAI) Output
        explanation = self.explainer.generate_explanation(final_score, breakdown, knockout, fuzzy_flags)
        
        result = {
            "final_score": round(final_score, 2),
            "knockout": knockout,
            "explanation": explanation,
            "breakdown": breakdown
        }
        
        return result
