from typing import List, Dict, Any
from app.ml.extractors.skills import load_esco_taxonomy
import logging

logger = logging.getLogger(__name__)

class SkillMatcher:
    """
    Calculates the overlap between JD skills and Candidate skills.
    Uses ESCO Graph Taxonomy to account for parent-child relationships
    (e.g., JD requires 'Machine Learning', candidate has 'XGBoost').
    """
    
    def __init__(self):
        self.taxonomy = load_esco_taxonomy()
        self.synonym_ontology = {
            "node": "node.js",
            "react": "react.js",
            "aws": "amazon web services",
            "gcp": "google cloud platform",
            "js": "javascript",
            "ts": "typescript",
            "k8s": "kubernetes",
            "ml": "machine learning",
            "ai": "artificial intelligence",
            "nlp": "natural language processing",
            "ui/ux": "user interface/user experience"
        }

        
    def get_parent(self, skill: str) -> str:
        """Returns the parent node for a skill, or the skill itself if it has no parent."""
        return self.taxonomy["graph"].get(skill.lower(), skill.title())

    def calculate_overlap(self, jd_skills: List[str], candidate_skills: List[str], raw_text: str = "") -> Dict[str, Any]:
        """
        Calculates a baseline skill match percentage.
        
        Returns:
            Dict containing:
                - match_percentage (float 0-100)
                - matched_skills (List[str])
                - missing_skills (List[str])
        """
        if not jd_skills:
            # If JD asks for no skills, it's technically a 100% match on requirements, 
            # or 0% depending on interpretation. Returning 0 to avoid false inflations.
            return {
                "match_percentage": 0.0,
                "matched_skills": [],
                "missing_skills": []
            }
            
        if not candidate_skills and not raw_text:
            return {
                "match_percentage": 0.0,
                "matched_skills": [],
                "missing_skills": jd_skills
            }

        matched = set()
        missing = set()
        
        # Pre-compute candidate parents for O(1) lookup
        candidate_parents = {}
        candidate_skills_lower = [s.lower() for s in candidate_skills]
        
        for cs in candidate_skills_lower:
            # Map candidate skill to synonym if exists
            cs_mapped = self.synonym_ontology.get(cs, cs)
            candidate_parents[self.get_parent(cs_mapped)] = cs_mapped

        for req_skill in jd_skills:
            req_lower = req_skill.lower()
            # Map required skill to synonym if exists
            req_mapped = self.synonym_ontology.get(req_lower, req_lower)
            req_parent = self.get_parent(req_mapped)
            
            # 1. Exact Match (with synonyms)
            if req_mapped in candidate_parents.values() or req_lower in candidate_skills_lower:
                matched.add(req_skill)
            # 2. Parent-Child Match (Candidate has a specific skill that falls under the required broad category)
            elif req_mapped in candidate_parents.values() or req_parent in candidate_parents:
                # Example: req_skill = "Machine Learning", candidate has "XGBoost"
                # req_parent = "Machine Learning", candidate_parents["Machine Learning"] = "xgboost"
                matched.add(req_skill)
            else:
                missing.add(req_skill)
                
        # 2.5 Zero-Shot Raw Text Fuzzy Match (LLM-Level Direct Match)
        # If the QA model missed it, check if it's literally mentioned in the text
        if missing and raw_text:
            import re
            raw_lower = raw_text.lower()
            still_missing = set()
            for m_skill in missing:
                # Basic substring match for terms >= 3 chars, but with word boundaries
                # to prevent "Design" from matching "Designed" (which led to false positives).
                if len(m_skill) >= 3:
                    pattern = rf"\b{re.escape(m_skill.lower())}\b"
                    if re.search(pattern, raw_lower):
                        matched.add(m_skill)
                        logger.info(f"Zero-Shot Match: Found '{m_skill}' in raw resume text.")
                        continue
                still_missing.add(m_skill)
            missing = still_missing
                
        # 3. Semantic Fallback (Prompt 27)
        # For skills that failed exact/graph/zero-shot match, check if they are semantically similar to candidate's skills
        semantic_matched = set()
        if missing and candidate_skills:
            try:
                from app.ml.scoring.vectors import get_shared_encoder
                import numpy as np
                
                # We instantiate it here if needed, though in production we should pass a shared instance
                # To prevent loading it multiple times if called in a loop, we cache it on the class instance
                if not hasattr(self, 'encoder'):
                    self.encoder = get_shared_encoder()
                    
                if self.encoder:
                    # Encode candidate skills once
                    cand_vectors = self.encoder.encode(candidate_skills)
                    
                    still_missing = set()
                    for m_skill in missing:
                        m_vector = self.encoder.encode([m_skill])[0]
                        
                        # Compute cosine similarity with all candidate skills
                        similarities = np.dot(cand_vectors, m_vector.T)
                        max_sim = np.max(similarities)
                        
                        logger.info(f"Similarity for '{m_skill}' vs candidate skills: max={max_sim:.2f}")
                        if max_sim >= 0.65: # Empirical threshold lowered from 0.75 to rescue adjacent semantic skills
                            semantic_matched.add(m_skill)
                            matched.add(m_skill)
                            logger.info(f"Semantic Rescue: '{m_skill}' matched with {max_sim:.2f} similarity.")
                        else:
                            still_missing.add(m_skill)
                            
                    missing = still_missing
                    
            except Exception as e:
                logger.error(f"Semantic Fallback failed: {e}")
                
        match_percentage = (len(matched) / len(jd_skills)) * 100.0 if jd_skills else 0.0
        
        # 4. Syntactic Validation (Defeating the Buzzword Stuffer)
        # DEPRECATED: We found this penalizes concise resumes too heavily.
        syntactic_valid = True
            
        return {
            "match_percentage": round(match_percentage, 2),
            "matched_skills": list(matched),
            "semantic_matched_skills": list(semantic_matched),
            "missing_skills": list(missing),
            "syntactic_valid": syntactic_valid
        }

