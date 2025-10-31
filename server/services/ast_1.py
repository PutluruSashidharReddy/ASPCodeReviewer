import os
from tree_sitter import Parser, Language

# --- Direct Language Imports and Object Creation ---
from tree_sitter_python import language as python_language_binding
from tree_sitter_cpp import language as cpp_language_binding
from tree_sitter_java import language as java_language_binding # ADDED

LANGUAGES = {
    'python': Language(python_language_binding()),
    'cpp': Language(cpp_language_binding()),
    'java': Language(java_language_binding()), # ADDED
}

# --- Tree-sitter Queries ---
QUERIES = {
    'python': {"call": "(call function:(identifier)@call_name)"},
    'cpp': {"call": "(call_expression function:(identifier)@call_name)"},
    'java': {"call": "(method_invocation name: (identifier)@call_name)"}, # ADDED
}

# --- Helper Functions ---
def is_node_present(start_node, target_type):
    if start_node.type == target_type: return True
    for child in start_node.children:
        if is_node_present(child, target_type): return True
    return False

def is_recursive(func_node, func_name, lang_name, language):
    try:
        call_query_str = QUERIES.get(lang_name, {}).get("call")
        if not call_query_str: return False
        query = language.query(call_query_str)
        for call, capture in query.captures(func_node):
            if capture == 'call_name' and call.text.decode() == func_name:
                return True
    except Exception: return False
    return False

def has_parameters(func_node, lang_name):
    if lang_name == 'python':
        params_node = func_node.child_by_field_name('parameters')
        return params_node and any(child.is_named for child in params_node.children)
    elif lang_name == 'cpp':
        declarator_node = func_node.child_by_field_name('declarator')
        if declarator_node:
            param_list = declarator_node.child_by_field_name('parameters')
            return param_list and param_list.named_child_count > 0
    # ADDED: Java logic
    elif lang_name == 'java':
        params_node = func_node.child_by_field_name('parameters')
        # The node is 'formal_parameters' which contains parameter nodes
        return params_node and params_node.named_child_count > 0
    return False

# --- Main Analysis Function ---
def analyze_code_with_treesitter(code_string, lang_name, print_ast_flag=False):
    try:
        language = LANGUAGES.get(lang_name)
        if not language:
            return [{"type": "Error", "message": f"Unsupported language: '{lang_name}'", "line": 0}], None
        
        parser = Parser()
        parser.language = language
        tree = parser.parse(bytes(code_string, "utf8"))
        root_node = tree.root_node
    except Exception as e:
        return [{"type": "Error", "message": f"Could not load parser. Error: {e}", "line": 0}], None

    issues = []
    
    def find_issues_recursively(node):
        node_type = node.type
        line_num = node.start_point[0] + 1

        # ADDED 'method_declaration' for Java
        if node_type in ['function_definition', 'method_declaration']:
            name_node = None
            if lang_name == 'cpp' and node_type == 'function_definition':
                declarator = node.child_by_field_name('declarator')
                if declarator: name_node = declarator.child_by_field_name('declarator')
            else:
                # This works for both Python and Java
                name_node = node.child_by_field_name('name')

            if name_node:
                func_name = name_node.text.decode()
                
                if is_recursive(node, func_name, lang_name, language):
                    # For Java, 'if_statement' node type is correct
                    if not is_node_present(node, 'if_statement'):
                        issues.append({"type": "Missing Recursion Base Case", "message": f"Recursive function '{func_name}' has no 'if' statement.", "line": line_num, "functionName": func_name})

                if has_parameters(node, lang_name):
                    
                    # --- CHANGE: START ---
                    # Exclude the 'main' method in Java from this check,
                    # as its 'String[] args' parameter is not a typical edge-case.
                    is_java_main_method = (lang_name == 'java' and func_name == 'main')

                    if not is_java_main_method and not is_node_present(node, 'if_statement'):
                    # --- CHANGE: END ---
                        issues.append({"type": "Absent Edge-Case Guard", "message": f"Function '{func_name}' has parameters but no 'if' statements.", "line": line_num, "functionName": func_name})

        if node_type == 'while_statement':
            condition = node.child_by_field_name('condition')
            if condition and condition.text.decode().lower().strip('()') == 'true':
                if not is_node_present(node, 'break_statement'):
                    issues.append({"type": "Potential Infinite Loop", "message": "A 'while(true)' loop was detected without a 'break' statement.", "line": line_num})

        for child in node.children:
            find_issues_recursively(child)

    find_issues_recursively(root_node)
    return sorted(issues, key=lambda x: x['line']), tree