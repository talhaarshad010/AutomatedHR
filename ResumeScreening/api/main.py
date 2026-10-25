from fastapi import FastAPI, HTTPException, UploadFile, File, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import spacy
import logging
import tempfile
import os
from utils.document_reader import extract_text
import logging
from extractors.synthesizer import ResumeSynthesizer
from extractors.jd_parser import JobDescriptionParser
from scoring.aggregator import ScoreCalculator
from api.feedback import router as feedback_router

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Initialize FastAPI App
app = FastAPI(title="Recruito AI Resume Screening API")

# Setup CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], # Allow frontend to access
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include sub-routers
app.include_router(feedback_router)

# Lazy-loaded Presidio Bias Mitigator
_bias_mitigator = None

def get_bias_mitigator():
    global _bias_mitigator
    if _bias_mitigator is None:
        try:
            from extractors.bias_mitigation import BiasMitigator
            _bias_mitigator = BiasMitigator()
        except ImportError:
            logger.error("Failed to load BiasMitigator.")
            _bias_mitigator = None
    return _bias_mitigator

class MatchRequest(BaseModel):
    resume_text: str
    jd_text: str

def apply_bias_mitigation(text: str) -> str:
    """
    Masks out PERSON, LOCATION, and DATE_TIME from the resume text 
    using Microsoft Presidio to reduce unconscious bias without destroying structural info.
    """
    mitigator = get_bias_mitigator()
    if mitigator:
        return mitigator.mitigate_bias(text)
    return text

# Singletons for heavy classes
resume_extractor = ResumeSynthesizer()
jd_parser = JobDescriptionParser()
score_calculator = ScoreCalculator()

@app.post("/match")
async def match_resume_to_jd(request: MatchRequest):
    """
    Full End-to-End Pipeline:
    1. Bias Mitigation (Mask Name/Location)
    2. Extract Resume JSON
    3. Extract JD JSON
    4. Calculate Aggregate Score
    """
    try:
        # Step 1: Bias Mitigation
        logger.info("Applying bias mitigation to resume...")
        clean_resume_text = apply_bias_mitigation(request.resume_text)
        
        # Step 2: Extraction
        logger.info("Parsing resume...")
        import json
        candidate_data_json = resume_extractor.process_resume(clean_resume_text)
        candidate_data = json.loads(candidate_data_json)
        candidate_data["raw_text"] = clean_resume_text
        
        logger.info("Parsing job description...")
        from schemas.job_description import ParsedJDSchema
        jd_schema_json = jd_parser.parse(request.jd_text)
        jd_schema = ParsedJDSchema.model_validate_json(jd_schema_json)
        
        # Step 3: Scoring
        logger.info("Scoring candidate...")
        result = score_calculator.calculate(candidate_data, jd_schema)
        
        # Append candidate info (without PII) for the frontend to display
        result["candidate_profile"] = candidate_data
        result["job_description"] = {
            "title": jd_schema.name,
            "skills": jd_schema.skills,
            "years": jd_schema.minimum_years_experience,
            "education": jd_schema.mandatory_degree
        }
        
        return result
        
    except Exception as e:
        logger.error(f"Error during matching pipeline: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.websocket("/ws/batch_match")
async def websocket_batch_match(websocket: WebSocket):
    await websocket.accept()
    try:
        # Receive payload from frontend: { "jd_text": "...", "resumes": [ {"id": "...", "filename": "...", "text": "..."} ] }
        data = await websocket.receive_json()
        jd_text = data.get("jd_text")
        resumes = data.get("resumes", [])
        
        if not jd_text or not resumes:
            await websocket.send_json({"type": "error", "message": "Missing JD or Resumes"})
            await websocket.close()
            return
            
        total = len(resumes)
        await websocket.send_json({
            "type": "progress",
            "progress": 5,
            "message": "Parsing Job Description..."
        })
        
        # 1. Parse JD once for the entire batch
        from schemas.job_description import ParsedJDSchema
        import json
        
        try:
            jd_schema_json = jd_parser.parse(jd_text)
            jd_schema = ParsedJDSchema.model_validate_json(jd_schema_json)
        except Exception as e:
            logger.error(f"Error parsing JD: {e}")
            await websocket.send_json({"type": "error", "message": f"Error parsing Job Description: {e}"})
            await websocket.close()
            return
            
        results = []
        
        # 2. Process each resume sequentially
        for idx, resume in enumerate(resumes):
            progress_base = 5 + int(95 * (idx / total))
            
            await websocket.send_json({
                "type": "progress",
                "progress": progress_base,
                "message": f"Scoring Candidate {idx + 1} of {total}: {resume.get('filename', 'Unknown')}"
            })
            
            try:
                clean_resume_text = apply_bias_mitigation(resume.get("text", ""))
                candidate_data_json = resume_extractor.process_resume(clean_resume_text)
                candidate_data = json.loads(candidate_data_json)
                candidate_data["raw_text"] = clean_resume_text
                
                result = score_calculator.calculate(candidate_data, jd_schema)
                
                result["candidate_profile"] = candidate_data
                result["id"] = resume.get("id")
                result["filename"] = resume.get("filename")
                
                results.append(result)
                
                # Send intermediate result to UI so it can update the leaderboard instantly
                await websocket.send_json({
                    "type": "result_update",
                    "result": result
                })
                
            except Exception as e:
                logger.error(f"Error processing resume {resume.get('filename')}: {e}")
                # We don't crash the whole batch if one fails, we just send an error for that specific resume
                await websocket.send_json({
                    "type": "result_error",
                    "id": resume.get("id"),
                    "filename": resume.get("filename"),
                    "message": str(e)
                })
                
        # 3. Final completion
        await websocket.send_json({
            "type": "complete",
            "progress": 100,
            "message": "Batch processing complete!",
            "results": results,
            "job_description": {
                "title": jd_schema.name,
                "skills": jd_schema.skills,
                "years": jd_schema.minimum_years_experience,
                "education": jd_schema.mandatory_degree
            }
        })
        
    except WebSocketDisconnect:
        logger.info("Client disconnected from WebSocket")
    except Exception as e:
        logger.error(f"Unexpected WebSocket error: {e}")
        try:
            await websocket.send_json({"type": "error", "message": str(e)})
        except:
            pass

@app.post("/extract_text")
async def extract_resume_text(file: UploadFile = File(...)):
    """
    Receives a PDF/DOCX file from the UI, extracts the text using our 
    robust OCR/PyMuPDF backend, and returns the raw string.
    """
    try:
        # Create a temporary file
        suffix = os.path.splitext(file.filename)[1] if file.filename else ".pdf"
        fd, path = tempfile.mkstemp(suffix=suffix)
        try:
            with os.fdopen(fd, 'wb') as f:
                content = await file.read()
                f.write(content)
            
            extracted = extract_text(path)
            if not extracted:
                raise HTTPException(status_code=400, detail="Could not extract text from file")
                
            return {"text": extracted}
        finally:
            # Clean up
            if os.path.exists(path):
                try:
                    os.remove(path)
                except Exception as e:
                    logger.warning(f"Could not remove temp file {path}: {e}")
    except Exception as e:
        logger.error(f"Error extracting text: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/health")
def health_check():
    return {"status": "healthy"}
