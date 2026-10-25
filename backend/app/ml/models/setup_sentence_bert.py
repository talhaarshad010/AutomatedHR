import os
import shutil
from pathlib import Path
from transformers import AutoTokenizer

def setup_sentence_bert(model_id: str = "sentence-transformers/all-MiniLM-L6-v2", 
                        output_dir: str = "models/sentence_bert_onnx"):
    """
    Downloads Sentence-BERT, exports to ONNX, and applies dynamic INT8 quantization.
    This creates an extremely fast, local embedding model that doesn't need a GPU.
    """
    try:
        from optimum.onnxruntime import ORTModelForFeatureExtraction
        from optimum.onnxruntime.configuration import AutoQuantizationConfig
        from optimum.onnxruntime import ORTQuantizer
    except ImportError:
        print("Please install optimum: pip install optimum[onnxruntime]")
        return

    print(f"Downloading {model_id} and exporting to ONNX...")
    
    # 1. Export PyTorch to ONNX
    tokenizer = AutoTokenizer.from_pretrained(model_id)
    # feature-extraction task ensures it gives us hidden states (embeddings)
    ort_model = ORTModelForFeatureExtraction.from_pretrained(model_id, export=True)
    
    temp_dir = output_dir + "_temp"
    
    # Save the base ONNX temporarily
    print(f"Saving temporary base ONNX model to {temp_dir}...")
    tokenizer.save_pretrained(temp_dir)
    ort_model.save_pretrained(temp_dir)
    
    # 2. Apply Dynamic INT8 Quantization
    print("Applying INT8 Dynamic Quantization for CPU speedup...")
    quantizer = ORTQuantizer.from_pretrained(ort_model)
    # Using AVX2 configuration for standard CPU optimization
    dqconfig = AutoQuantizationConfig.avx2(is_static=False, per_channel=False)
    
    # Quantize and save directly to output directory
    quantizer.quantize(save_dir=output_dir, quantization_config=dqconfig)
    
    # Move tokenizer to final quantized directory
    tokenizer.save_pretrained(output_dir)
    
    print(f"Quantized ONNX model saved successfully to: {output_dir}")
    
    # Clean up temp dir
    try:
        shutil.rmtree(temp_dir)
        print("Cleaned up temporary unquantized model.")
    except Exception as e:
        print(f"Failed to clean up temp directory {temp_dir}: {e}")

if __name__ == "__main__":
    setup_sentence_bert()
