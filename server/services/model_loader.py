# /services/model_loader.py

from transformers import pipeline
import torch

class ModelLoader:
    def __init__(self):
        self.pipeline = None
        self.load_model()

    def load_model(self):
        """Loads the CodeT5 model and tokenizer into memory."""
        try:
            print("🚀 Loading the fine-tuned model on CPU...")
            # Path to your local fine-tuned model
            model_path = "./utils/codet5-bug-fixer-best-model" 
            
            # The `device=-1` argument explicitly tells the pipeline to use the CPU.
            self.pipeline = pipeline(
                'text2text-generation',
                model=model_path,
                tokenizer=model_path,
                device=-1  # Use -1 for CPU
            )
            print("✅ Model loaded successfully!")
        except Exception as e:
            print(f"❌ Error loading model: {e}")
            self.pipeline = None

    def get_suggestion(self, code):
        """Generates a bug fix suggestion for the given code."""
        if not self.pipeline:
            return "Model is not available."
        
        try:
            prefix = "fix bug: "
            prompt = prefix + code
            
            # Run the pipeline
            result = self.pipeline(prompt, max_length=256, num_return_sequences=1)
            
            # Extract and return the generated text
            return result[0]['generated_text']
        except Exception as e:
            print(f"❌ Error during inference: {e}")
            return "Could not generate a suggestion."

# Create a single, shared instance of the model loader
# This ensures the model is loaded only once when the module is first imported.
model_fixer = ModelLoader()