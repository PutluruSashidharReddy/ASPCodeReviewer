import torch
from transformers import pipeline

# --- Configuration ---
# Path to your local fine-tuned model
MODEL_PATH = "./codet5-bug-fixer-best-model" 
PREFIX = "fix bug: "

# Hugging Face pipeline will automatically use CPU since no GPU is available.
# The `device=-1` argument explicitly tells the pipeline to use the CPU.
print("🚀 Loading the fine-tuned model on CPU...")
fix_bug_pipeline = pipeline(
    'text2text-generation',
    model=MODEL_PATH,
    tokenizer=MODEL_PATH,
    device=-1 
)
print("✅ Model loaded successfully!")

# --- Create a list of buggy code snippets to test ---
test_cases = [
    {
        "language": "Python",
        "description": "Uninitialized variable",
        "code": """
def calculate_sum(numbers):
    for n in numbers:
        total += n
    return total
"""
    },
    {
        "language": "Java",
        "description": "Null Pointer Dereference",
        "code": """
public class StringProcessor {
    public static int getLength(String s) {
        int i = 0;

        while(i < s.length){
        }
    }
}
"""
    },
    {
        "language": "C++",
        "description": "Off-by-one / Out-of-bounds access",
        "code": """
#include <vector>
#include <numeric>

int sum_vector(const std::vector<int>& v) {
    int sum = 0;
    for (int i = 0; i <= v.size(); ++i) {
        sum += v[i];
    }
    return sum;
}
"""
    },
    {
        "language": "Python",
        "description": "Division by zero",
        "code": """
def calculate_ratio(a, b):
    return a / b
"""
    }
]

# --- Run inference on all test cases ---
print("\nStarting inference on test cases...")
for i, case in enumerate(test_cases):
    print(f"================== TEST CASE {i+1} ==================")
    print(f"Language: {case['language']}")
    print(f"Bug Type: {case['description']}")
    print("\nINPUT - Buggy Code:")
    print(case['code'])

    # Prepare the prompt and run the pipeline
    prompt = PREFIX + case['code']
    result = fix_bug_pipeline(prompt, max_length=128)

    print("\nOUTPUT - Model's Suggested Fix:")
    # The output from the pipeline is a list of dictionaries
    print(result[0]['generated_text'])
    print("=================================================\n")

print("\n✅ All test cases complete.")