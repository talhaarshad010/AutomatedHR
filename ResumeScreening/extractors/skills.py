import os
import csv
import logging
from typing import Dict, List, Any
from functools import lru_cache
from spacy.matcher import PhraseMatcher
from extractors.base import get_nlp
import spacy

logger = logging.getLogger(__name__)

@lru_cache(maxsize=1)
def load_esco_taxonomy() -> Dict[str, Any]:
    """
    Loads and caches the ESCO skills taxonomy and its hierarchical graph.
    The @lru_cache ensures this massive IO/Memory operation only happens exactly once.
    
    Returns a dictionary containing:
        - 'skills': Set of all skill labels (preferred and alternative)
        - 'graph': Dict mapping specific skill labels to their broader parent categories
    """
    base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    data_dir = os.path.join(base_dir, "data", "ESCO dataset - v1.2.1 - classification - en - csv")
    
    skills_file = os.path.join(data_dir, "skills_en.csv")
    relations_file = os.path.join(data_dir, "broaderRelationsSkillPillar_en.csv")
    
    taxonomy = {
        "skills": set(),
        "graph": {}
    }
    
    if not os.path.exists(skills_file) or not os.path.exists(relations_file):
        logger.error(f"ESCO dataset not found in {data_dir}. Falling back to basic skills.")
        taxonomy["skills"] = {"xgboost", "machine learning", "python", "data analysis"}
        taxonomy["graph"] = {"xgboost": "Machine Learning", "python": "Programming"}
        return taxonomy

    logger.info("Loading ESCO Skill Taxonomy into cache...")
    
    # 1. Load broader relations first (Child -> Parent mapping)
    try:
        with open(relations_file, mode='r', encoding='utf-8') as f:
            reader = csv.DictReader(f)
            for row in reader:
                child = row.get("conceptLabel", "").strip().lower()
                parent = row.get("broaderLabel", "").strip().title()
                if child and parent:
                    taxonomy["graph"][child] = parent
    except Exception as e:
        logger.error(f"Error loading ESCO relations file: {e}")

    # 2. Load skills and alt labels
    try:
        with open(skills_file, mode='r', encoding='utf-8') as f:
            reader = csv.DictReader(f)
            for row in reader:
                pref_label = row.get("preferredLabel", "").strip().lower()
                alt_labels_raw = row.get("altLabels", "")
                
                if pref_label:
                    taxonomy["skills"].add(pref_label)
                    
                if alt_labels_raw:
                    # ESCO altLabels are separated by newlines within the CSV cell
                    alt_labels = [l.strip().lower() for l in alt_labels_raw.split('\n') if l.strip()]
                    for alt in alt_labels:
                        taxonomy["skills"].add(alt)
                        # Inherit the parent of the preferred label
                        if pref_label in taxonomy["graph"]:
                            taxonomy["graph"][alt] = taxonomy["graph"][pref_label]
                            
    except Exception as e:
        logger.error(f"Error loading ESCO skills file: {e}")

    # Explicit hardcode for prompt requirement: XGBoost is often too specific/new for ESCO
    taxonomy["skills"].add("xgboost")
    taxonomy["graph"]["xgboost"] = "Machine Learning"
    
    # Inject Modern IT Skills missing from ESCO
    modern_skills = {
        "docker": "Containerization",
        "kubernetes": "Container Orchestration",
        "aws": "Cloud Computing",
        "gcp": "Cloud Computing",
        "azure": "Cloud Computing",
        "terraform": "Infrastructure as Code",
        "ansible": "Infrastructure as Code",
        "cloudformation": "Infrastructure as Code",
        "github actions": "CI/CD",
        "jenkins": "CI/CD",
        "gitlab ci": "CI/CD",
        "prometheus": "Monitoring",
        "grafana": "Monitoring",
        "elk stack": "Monitoring",
        "react native": "Mobile Development",
        "next.js": "Web Development",
        "fastapi": "Web Development"
    }
    
    for skill, parent in modern_skills.items():
        taxonomy["skills"].add(skill)
        taxonomy["graph"][skill] = parent
    
    logger.info(f"Loaded {len(taxonomy['skills'])} skills into graph taxonomy.")
    return taxonomy


class SkillExtractor:
    """
    Extracts skills from text and categorizes them using a hierarchical graph taxonomy.
    """
    def __init__(self):
        self.nlp = get_nlp()
        self.taxonomy = load_esco_taxonomy()
        
        if self.nlp:
            # We match on lowercase ('LOWER') to make extraction case-insensitive
            self.matcher = PhraseMatcher(self.nlp.vocab, attr="LOWER")
            self._initialize_matcher()
        else:
            self.matcher = None
            logger.warning("spaCy pipeline not available. Skill extraction disabled.")
            
        self.exclusion_list = {
            "english", "urdu", "french", "spanish", "german", "arabic", "hindi",
            "communication", "teamwork", "leadership", "problem solving", "time management",
            "adaptability", "critical thinking", "collaboration", "work ethic",
            "interpersonal skills", "flexibility", "organization"
        }

    def _initialize_matcher(self):
        """
        Builds the PhraseMatcher efficiently.
        Using nlp.tokenizer.pipe is exponentially faster than processing documents individually
        when loading 100,000+ ESCO skills.
        """
        logger.info("Compiling PhraseMatcher with skill taxonomy... (This might take a few seconds)")
        skills_list = list(self.taxonomy["skills"])
        
        # Fast tokenization for matcher patterns
        patterns = list(self.nlp.tokenizer.pipe(skills_list))
        self.matcher.add("SKILL", patterns)
        logger.info("PhraseMatcher compiled successfully.")

    def extract(self, sections: Dict[str, str]) -> Dict[str, Any]:
        """
        Scans text sections for skills, filters out soft skills/languages, 
        and maps them to their parent nodes.
        
        Args:
            sections (Dict[str, str]): Segmented resume sections.
            
        Returns:
            Dict containing:
                - 'flat_skills': A simple list of identified skills.
                - 'categorized_skills': A dict grouping skills by their hierarchical parent.
        """
        result = {
            "flat_skills": set(),
            "categorized_skills": {}
        }
        
        if not sections or not self.matcher or not self.nlp:
            return {"flat_skills": [], "categorized_skills": {}}
            
        for section_name, section_text in sections.items():
            if not section_text.strip():
                continue
                
            doc = self.nlp(section_text)
            matches = self.matcher(doc)
            
            spans = [doc[start:end] for match_id, start, end in matches]
            filtered_spans = spacy.util.filter_spans(spans) if hasattr(spacy, 'util') else spans
            
            for span in filtered_spans:
                skill_found = span.text.lower()
                
                if skill_found in self.exclusion_list:
                    continue
                
                parent_node = self.taxonomy["graph"].get(skill_found, "Domain Specific")
                formatted_skill = skill_found.title()
                
                result["flat_skills"].add(formatted_skill)
                
                if parent_node not in result["categorized_skills"]:
                    result["categorized_skills"][parent_node] = set()
                result["categorized_skills"][parent_node].add(formatted_skill)
            
        # Convert sets to lists for JSON compatibility downstream
        return {
            "flat_skills": sorted(list(result["flat_skills"])),
            "categorized_skills": {k: sorted(list(v)) for k, v in result["categorized_skills"].items()}
        }
