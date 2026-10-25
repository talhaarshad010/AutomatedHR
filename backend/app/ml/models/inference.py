import os
from pathlib import Path
from transformers import AutoTokenizer, pipeline
import warnings

from app.ml.paths import QA_MODEL_ONNX_PATH, QA_MODEL_PT_PATH

# Suppress optimum/onnx warnings
warnings.filterwarnings("ignore", category=FutureWarning)

class QARunner:
    """
    Wrapper class for extremely fast CPU/GPU inference using our fine-tuned 
    RoBERTa QA model via ONNX Runtime (Quantized INT8).
    """
    def __init__(self, model_path: str = QA_MODEL_ONNX_PATH):
        self.model_path = model_path
        
        # Check if ONNX model exists. If not, fallback to standard PyTorch, or prompt to convert
        if not os.path.exists(self.model_path):
            print(f"ONNX model not found at {self.model_path}.")
            print("Running in PyTorch mode (slower). Run `QARunner.convert_to_onnx()` to speed up!")
            self.model_path = QA_MODEL_PT_PATH
            self.is_onnx = False
        else:
            self.is_onnx = True

        print(f"Loading QA Pipeline from: {self.model_path} (ONNX: {self.is_onnx})")
        self.tokenizer = AutoTokenizer.from_pretrained(self.model_path)
        
        if self.is_onnx:
            try:
                from optimum.onnxruntime import ORTModelForQuestionAnswering
                # Load the quantized ONNX model
                onnx_file = "model_quantized.onnx" if os.path.exists(os.path.join(self.model_path, "model_quantized.onnx")) else "model.onnx"
                model = ORTModelForQuestionAnswering.from_pretrained(self.model_path, file_name=onnx_file)
                self.qa_pipeline = pipeline("question-answering", model=model, tokenizer=self.tokenizer)
            except ImportError:
                print("Missing ONNX libraries! Run: pip install optimum[onnxruntime]")
                raise
        else:
            from transformers import AutoModelForQuestionAnswering
            model = AutoModelForQuestionAnswering.from_pretrained(self.model_path)
            self.qa_pipeline = pipeline("question-answering", model=model, tokenizer=self.tokenizer)

    def extract(self, context: str, question: str) -> dict:
        """
        Runs the Extractive QA model on the given context and question.
        Returns a dict containing 'answer', 'score' (confidence), 'start', and 'end'.
        """
        # Handle cases where context might be slightly longer than 512 tokens
        result = self.qa_pipeline(
            question=question, 
            context=context,
            handle_impossible_answer=False, # We assume the answer exists if threshold > 0.3
            max_answer_len=100
        )
        return result

    @staticmethod
    def convert_to_onnx(pytorch_model_path: str = "models/local_qa_model", 
                        onnx_output_path: str = "models/local_qa_model_onnx"):
        """
        Utility to convert the raw PyTorch model exported from Colab 
        into an INT8-Quantized ONNX model for lightning fast CPU inference.
        """
        try:
            from optimum.onnxruntime import ORTModelForQuestionAnswering
            from optimum.onnxruntime.configuration import AutoQuantizationConfig
            from optimum.onnxruntime import ORTQuantizer
        except ImportError:
            print("Please install optimum: pip install optimum[onnxruntime]")
            return

        print(f"Loading PyTorch model from {pytorch_model_path}...")
        
        # 1. Export PyTorch to ONNX
        tokenizer = AutoTokenizer.from_pretrained(pytorch_model_path)
        ort_model = ORTModelForQuestionAnswering.from_pretrained(pytorch_model_path, export=True)
        
        # Save unquantized ONNX temporarily
        temp_dir = onnx_output_path + "_temp"
        tokenizer.save_pretrained(temp_dir)
        ort_model.save_pretrained(temp_dir)
        
        print("Applying INT8 Dynamic Quantization for CPU speedup...")
        # 2. Apply Dynamic INT8 Quantization
        quantizer = ORTQuantizer.from_pretrained(ort_model)
        dqconfig = AutoQuantizationConfig.avx2(is_static=False, per_channel=False)
        quantizer.quantize(save_dir=onnx_output_path, quantization_config=dqconfig)
        
        # Move tokenizer files to final quantized directory
        tokenizer.save_pretrained(onnx_output_path)
        
        print(f"Quantized ONNX model saved successfully to: {onnx_output_path}")

# Quick test if run directly
if __name__ == "__main__":
    import sys
    # If passed 'convert' arg, run the conversion
    if len(sys.argv) > 1 and sys.argv[1] == "convert":
        QARunner.convert_to_onnx()
    else:
        # Test Inference
        runner = QARunner()
        sample_context = "John Doe is a Senior Software Engineer at Google with 5 years of experience. He graduated from MIT with a Bachelor of Science in Computer Science in 2018."
        print(f"\nContext: {sample_context}")
        
        q1 = "What is the job title or designation of the candidate?"
        ans1 = runner.extract(sample_context, q1)
        print(f"\nQ: {q1}\nA: {ans1['answer']} (Score: {ans1['score']:.2f})")
        
        q2 = "What is the name of the company the candidate worked at?"
        ans2 = runner.extract(sample_context, q2)
        print(f"\nQ: {q2}\nA: {ans2['answer']} (Score: {ans2['score']:.2f})")
