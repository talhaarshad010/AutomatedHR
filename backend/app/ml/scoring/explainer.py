from typing import Dict, Any

class ScoreExplainer:
    """
    Generates human-readable explanations based on the deterministic score breakdown.
    Acts as a lightweight alternative to SHAP for linear weighted models.
    """
    
    def generate_explanation(self, final_score: float, breakdown: Dict[str, Any], knockout: Dict[str, Any], fuzzy_flags: Dict[str, bool] = None) -> str:
        """
        Synthesizes the scoring details into a concise UI-ready string.
        """
        fuzzy_flags = fuzzy_flags or {}
        
        # 1. Knockout Check
        if knockout.get("failed"):
            return f"Candidate rejected: {knockout.get('reason')}."
            
        parts = []
        
        # Fuzzy Flag: Overrides
        if fuzzy_flags.get("knockout_override"):
            if "skill" in knockout.get('reason', '').lower():
                parts.append("Exceptional skills compensated for initial knockout deficits")
            else:
                parts.append("Minor experience deficit penalized but did not result in rejection")
            
        # 2. Skills Analysis
        skills = breakdown.get("skills", {})
        matched_count = len(skills.get("matched", [])) + len(skills.get("semantic_matched", []))
        total_skills = matched_count + len(skills.get("missing", []))
        
        if total_skills > 0:
            skill_part = f"Matched {matched_count}/{total_skills} required skills"
            if len(skills.get("semantic_matched", [])) > 0:
                skill_part += " (including semantic/parent-node matches)"
            parts.append(skill_part)
            
        # 3. Experience Context Analysis
        exp = breakdown.get("experience_context", {})
        exp_score = exp.get("score", 0.0)
        
        if exp_score >= 80:
            exp_qual = "Strong"
        elif exp_score >= 50:
            exp_qual = "Moderate"
        else:
            exp_qual = "Weak"
            
        parts.append(f"Experience alignment is {exp_qual} ({exp_score}%)")
        
        # Fuzzy Flag: Synergy Bonus
        if fuzzy_flags.get("synergy_bonus"):
            parts.append("Demonstrated high synergy between skills and contextual experience (+Bonus applied)")
        
        # 4. Years & Education Analysis
        years = breakdown.get("years_experience", {})
        years_score = years.get("score", 0.0)
        
        if years_score < 100 and years_score > 0:
            parts.append("Has partial years of experience")
        elif years_score == 0:
            # We don't penalize completely if it's missing entirely unless JD strictly failed knockout
            pass 
            
        edu = breakdown.get("education", {})
        edu_score = edu.get("score", 0.0)
        
        if fuzzy_flags.get("education_substitution"):
            parts.append("Lacked preferred degree, but extensive extra experience was substituted")
        elif edu_score == 0.0:
            parts.append("Lacks preferred education level")
            
        return "; ".join(parts) + "."
