import os
import json
import logging
import re
from typing import List, Dict, Any, Optional
from pydantic import BaseModel, Field

# Import our custom heuristic extractors (Phase 2)
from app.ml.extractors.segmenter import ResumeSegmenter
from app.ml.extractors.contact import ContactExtractor
from app.ml.extractors.skills import SkillExtractor
from app.ml.extractors.education import EducationExtractor
from app.ml.extractors.dates import DateExtractor

logger = logging.getLogger(__name__)

# ==========================================
# STRICT PYDANTIC SCHEMAS FOR DATA VALIDATION
# ==========================================

class ContactSchema(BaseModel):
    email: Optional[str] = None
    phone: Optional[str] = None
    linkedin: Optional[str] = None
    github: Optional[str] = None
    websites: List[str] = Field(default_factory=list)
    location: Optional[str] = None

class ExperienceSchema(BaseModel):
    company: Optional[str] = None
    designation: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    duration_months: Optional[int] = None
    description: Optional[str] = None

class EducationSchema(BaseModel):
    college: Optional[str] = None
    degree: Optional[str] = None
    degree_level: Optional[str] = None
    major: Optional[str] = None
    graduation_year: Optional[str] = None

class ParsedResumeSchema(BaseModel):
    name: Optional[str] = None
    contact: ContactSchema = Field(default_factory=ContactSchema)
    skills: List[str] = Field(default_factory=list)
    experience: List[ExperienceSchema] = Field(default_factory=list)
    education: List[EducationSchema] = Field(default_factory=list)
    projects: List[str] = Field(default_factory=list)
    certifications: List[str] = Field(default_factory=list)
    languages: List[str] = Field(default_factory=list)
    soft_skills: List[str] = Field(default_factory=list)
    awards: List[str] = Field(default_factory=list)
    raw_entities: List[Dict[str, Any]] = Field(default_factory=list)

# ==========================================
# SYNTHESIZER PIPELINE (Phase 2 / Prompt 10 Status)
# ==========================================

class ResumeSynthesizer:
    """
    The orchestrator that combines deterministic heuristic extractions (Phase 2)
    with the local ONNX Extractive QA model (Phase 3) into a perfectly typed JSON schema.
    """
    def __init__(self):
        logger.info("Initializing Heuristic Extractors (Rules & Regex)...")
        self.segmenter = ResumeSegmenter()
        self.contact_extractor = ContactExtractor()
        self.skill_extractor = SkillExtractor()
        self.edu_extractor = EducationExtractor()
        
        logger.info("Initializing Local Extractive QA Model (ONNX)...")
        from app.ml.models.inference import QARunner
        try:
            self.qa_runner = QARunner()
        except Exception as e:
            logger.error(f"Failed to load QA Runner: {e}")
            self.qa_runner = None

    def _qa_extract(self, text: str, question: str, threshold: float = 0.3) -> Optional[str]:
        """Runs QA model and discards answers below the confidence threshold."""
        if not self.qa_runner:
            return None
        try:
            result = self.qa_runner.extract(text, question)
            if result and result.get("score", 0.0) >= threshold:
                return result.get("answer")
            return None
        except Exception as e:
            logger.warning(f"QA extraction failed for question '{question}': {e}")
            return None

    def _chunk_text(self, text: str, chunk_size: int = 5) -> list[str]:
        """Splits text into overlapping chunks of lines to isolate jobs/degrees."""
        lines = [line.strip() for line in text.split('\n') if line.strip()]
        chunks = []
        for i in range(0, max(1, len(lines)), max(1, chunk_size - 1)):
            chunk = "\n".join(lines[i:i + chunk_size])
            if chunk.strip():
                chunks.append(chunk)
        return chunks

    def process_resume(self, text: str) -> str:
        """
        Runs the hybrid extraction pipeline and returns a validated JSON string.
        """
        if not text.strip():
            logger.warning("Empty text provided to synthesizer.")
            return ParsedResumeSchema().model_dump_json(indent=2)
            
        logger.info("Step 1: Segmenting resume into structural sections...")
        sections = self.segmenter.segment(text)
        
        logger.info("Step 2: Extracting deterministic contact info and skills...")
        contact_raw = self.contact_extractor.extract(text)
        skills_raw = self.skill_extractor.extract(sections)
        
        logger.info("Step 3: Extracting Education via rule-based heuristics...")
        edu_raw = []
        if hasattr(self.edu_extractor, "extract"):
            edu_raw = self.edu_extractor.extract(sections.get("education", ""))
            
        logger.info("Step 4: Enhancing extraction with ML-based Question Answering (Chunking)...")
        # Global Extractions
        ml_name = self._qa_extract(text, "What is the full name of the candidate?", threshold=0.2)
        ml_languages = self._qa_extract(text, "What spoken or written languages does the candidate know?", threshold=0.0)
        ml_soft_skills = self._qa_extract(text, "What are the candidate's soft skills or interpersonal skills?", threshold=0.0)
        ml_awards = self._qa_extract(text, "What awards, honors, or scholarships has the candidate received?", threshold=0.0)
        
        # 1. Contact Mapping
        contact_schema = ContactSchema(
            email=contact_raw.get("email"),
            phone=contact_raw.get("phone"),
            linkedin=contact_raw.get("linkedin"),
            github=contact_raw.get("github"),
            websites=contact_raw.get("urls", [])
        )
        
        # 2. Education Mapping (Hybrid heuristic + ML Chunking)
        education_list = []
        for edu in edu_raw:
            if isinstance(edu, dict):
                education_list.append(EducationSchema(
                    college=edu.get("institution") or edu.get("college"),
                    degree=edu.get("degree"),
                    degree_level=edu.get("degree_level"),
                    major=edu.get("major"),
                    graduation_year=edu.get("graduation_year") or edu.get("year")
                ))
        
        education_text = sections.get("education", "")
        if education_text:
            edu_chunks = self._chunk_text(education_text, chunk_size=4)
            for chunk in edu_chunks:
                ml_college = self._qa_extract(chunk, "What university or college did the candidate attend?", threshold=0.0)
                ml_degree = self._qa_extract(chunk, "What is the candidate's highest degree or qualification?", threshold=0.0)
                ml_major = self._qa_extract(chunk, "What is the candidate's major or field of study?", threshold=0.0)
                ml_grad_year = self._qa_extract(chunk, "In what year did the candidate graduate?", threshold=0.0)
                
                # JUNK FILTERING
                if ml_college and (len(ml_college) <= 2 or ml_college.endswith('.')): ml_college = None
                if ml_degree and (len(ml_degree) <= 2 or ml_degree.endswith('.')): ml_degree = None
                if ml_major and (len(ml_major) <= 2 or ml_major.endswith('.')): ml_major = None
                
                if ml_college or ml_degree or ml_major:
                    # Prevent exact duplicates
                    if not any(e.college == ml_college and e.degree == ml_degree and e.major == ml_major for e in education_list):
                        education_list.append(EducationSchema(
                            college=ml_college,
                            degree=ml_degree,
                            major=ml_major,
                            graduation_year=ml_grad_year
                        ))
            
        # 3. Experience Mapping (ML Chunking + Regex Dates)
        experience_list = []
        experience_text = sections.get("experience", "")
        if experience_text:
            exp_chunks = self._chunk_text(experience_text, chunk_size=5)
            
            date_extractor = DateExtractor()
            date_pattern = date_extractor.date_range_pattern
            
            for chunk in exp_chunks:
                ml_company = self._qa_extract(chunk, "What is the name of the company the candidate worked at?", threshold=0.0)
                ml_job_title = self._qa_extract(chunk, "What is the job title or designation of the candidate?", threshold=0.0)
                ml_desc = self._qa_extract(chunk, "What were the candidate's responsibilities, duties, or achievements?", threshold=0.0)
                
                # JUNK FILTERING: ML models with 0.0 threshold often grab periods or fragments
                if ml_company and (len(ml_company) <= 2 or ml_company.endswith('.')):
                    ml_company = None
                if ml_job_title and (len(ml_job_title) <= 2 or ml_job_title.endswith('.')):
                    ml_job_title = None
                if ml_desc and (len(ml_desc) <= 5):
                    ml_desc = None
                
                if ml_company or ml_job_title:
                    # Extract Dates via Regex
                    start_d, end_d, duration = None, None, 0
                    date_match = date_pattern.search(chunk)
                    if date_match:
                        start_d = date_match.group(1).strip()
                        end_d = date_match.group(2).strip()
                        
                        start_date_obj = date_extractor.parse_date(start_d)
                        end_date_obj = date_extractor.parse_date(end_d)
                        if start_date_obj and end_date_obj:
                            if start_date_obj > end_date_obj:
                                start_date_obj, end_date_obj = end_date_obj, start_date_obj
                            delta = end_date_obj - start_date_obj
                            duration = round(delta.days / 30.44)
                        
                    # Prevent duplicates
                    if not any(e.company == ml_company and e.designation == ml_job_title for e in experience_list):
                        experience_list.append(ExperienceSchema(
                            company=ml_company,
                            designation=ml_job_title,
                            start_date=start_d,
                            end_date=end_d,
                            duration_months=duration,
                            description=ml_desc
                        ))
            
        # 4. Compile the final strictly-validated model
        final_name = ml_name if ml_name else contact_raw.get("name")
        
        # 5. Extract Projects and Certifications (Line-by-line fallback)
        projects_text = sections.get("projects", "")
        projects_list = [p.strip() for p in projects_text.split('\n') if p.strip() and not p.strip().startswith('PROJECTS')]
        
        certs_text = sections.get("certifications", "")
        certs_list = [c.strip() for c in certs_text.split('\n') if c.strip() and not c.strip().startswith('CERTIFICATIONS')]
        
        # 6. Additional Global Metrics
        languages_list = [l.strip() for l in sections.get("languages", "").split('\n') if l.strip() and not l.strip().startswith('LANGUAGES')]
        if not languages_list and ml_languages: languages_list = [ml_languages]
        
        awards_list = [a.strip() for a in sections.get("achievements", "").split('\n') if a.strip() and not a.strip().startswith('ACHIEVEMENTS')]
        if not awards_list and ml_awards: awards_list = [ml_awards]
        
        soft_skills_list = [ml_soft_skills] if ml_soft_skills else []
        
        final_profile = ParsedResumeSchema(
            name=final_name,
            contact=contact_schema,
            skills=skills_raw.get("flat_skills", []),
            experience=experience_list,
            education=education_list,
            projects=projects_list,
            certifications=certs_list,
            languages=languages_list,
            soft_skills=soft_skills_list,
            awards=awards_list,
            raw_entities=[] 
        )
        
        return final_profile.model_dump_json(indent=2)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
    
    # Test the Hybrid Synthesizer
    sample_resume = '''
    John Doe
    San Francisco, CA
    john.doe@email.com | github.com/johndoe | linkedin.com/in/johndoe
    
    SKILLS
    Python, Machine Learning, React, AWS, Docker, PyTorch
    
    EXPERIENCE
    Google
    Senior Software Engineer
    Jan 2020 - Present
    Developed amazing AI models.
    
    EDUCATION
    Stanford University
    Master of Science in Computer Science
    2018
    '''
    
    synthesizer = ResumeSynthesizer()
    json_output = synthesizer.process_resume(sample_resume)
    
    print("\n" + "="*50)
    print("FINAL SYNTHESIZED JSON PROFILE (Hybrid ML + Heuristic):")
    print("="*50)
    print(json_output)

