import os
import docker
import tempfile
from collections import Counter
from datetime import timedelta
from django.utils import timezone
from django.db.models import Count, Sum
from django.shortcuts import get_object_or_404
from django.db.models.functions import TruncDay
from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView
from .models import Code
from .serializers import CodeSerializer, CodeCreateSerializer, CodeAnalysisSerializer
from .ast_1 import analyze_code_with_treesitter
from .model_loader import model_fixer
from tree_sitter import Parser
from .ast_1 import LANGUAGES

DOCKER_CONFIG = {
    'python': {'image': 'python:3.10-slim', 'filename': 'script.py', 'command': ['python', 'script.py']},
    'cpp': {'image': 'gcc:latest', 'filename': 'script.cpp', 'command': ['sh', '-c', 'g++ -o program script.cpp && ./program']},
}


class FuzzCodeAPIView(APIView):
    """
    Endpoint for fuzzing user-submitted code with AI-generated test cases.
    If code has issues from analysis, uses AI to generate targeted edge cases.
    """
    permission_classes = [IsAuthenticated]
    
    def post(self, request, *args, **kwargs):
        import traceback
        from .fuzzer import fuzzer
        
        print("\n" + "="*60)
        print("🧪 FUZZ API CALLED")
        print("="*60)
        
        code = request.data.get('code', '')
        language = request.data.get('language', '')
        fuzz_type = request.data.get('fuzz_type', 'auto')
        
        # NEW: Get analysis issues if available
        has_issues = request.data.get('has_issues', False)
        issues = request.data.get('issues', [])
        
        print(f"Code length: {len(code)}")
        print(f"Language: {language}")
        print(f"Has issues from analysis: {has_issues}")
        print(f"Number of issues: {len(issues)}")
        
        if not code or not language:
            return Response(
                {'error': 'Code and language are required.'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        if language not in ['python', 'cpp']:
            return Response(
                {'error': 'Supported languages: python, cpp'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        try:
            # Run fuzzing with issue information
            print("Calling fuzzer.fuzz_code()...")
            fuzz_results = fuzzer.fuzz_code(
                code=code, 
                language=language, 
                fuzz_type=fuzz_type,
                has_issues=has_issues,
                issues=issues
            )
            print(f"Fuzzer returned: {fuzz_results.get('analysis', {})}")
            
            # Save fuzzing results to database
            if request.data.get('save_results', True) and fuzz_results.get('analysis'):
                try:
                    submission = Code.objects.create(
                        user=request.user,
                        code=code,
                        language=language,
                        title=f"Fuzz Test - {language}",
                        description=f"{'AI-powered' if has_issues else 'Standard'} fuzzing with {fuzz_type} test cases",
                        issues=fuzz_results.get('analysis', {}).get('issues', []),
                        issue_count=fuzz_results.get('analysis', {}).get('failed', 0),
                        analysis_status='analyzed'
                    )
                    fuzz_results['submission_id'] = submission.id
                    print(f"Saved to database with ID: {submission.id}")
                except Exception as db_error:
                    print(f"Database save error: {db_error}")
            
            return Response(fuzz_results, status=status.HTTP_200_OK)
            
        except Exception as e:
            error_trace = traceback.format_exc()
            print(f"ERROR in FuzzCodeAPIView:")
            print(error_trace)
            return Response(
                {
                    'error': f'Fuzzing failed: {str(e)}',
                    'analysis': {"total_tests": 0, "passed": 0, "failed": 0, "pass_rate": 0, "issues": []}
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class RunCodeAPIView(APIView):
    """
    Handles running user-submitted code in a secure Docker container.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request, *args, **kwargs):
        code = request.data.get('code', '')
        language = request.data.get('language', '')
        
        if not code or not language or language not in DOCKER_CONFIG:
            return Response({'error': 'Valid code and language (python, cpp) are required.'}, status=status.HTTP_400_BAD_REQUEST)

        config = DOCKER_CONFIG[language]
        
        try:
            client = docker.from_env()
            client.ping()
        except docker.errors.DockerException:
            return Response({'error': "Could not connect to Docker. Is Docker Desktop running?"}, status=status.HTTP_503_SERVICE_UNAVAILABLE)

        with tempfile.TemporaryDirectory() as temp_dir:
            file_path = os.path.join(temp_dir, config['filename'])
            with open(file_path, 'w') as f:
                f.write(code)
            
            try:
                abs_temp_dir = os.path.abspath(temp_dir)
                
                container = client.containers.run(
                    image=config['image'], 
                    command=config['command'],
                    volumes={abs_temp_dir: {'bind': '/app', 'mode': 'rw'}}, 
                    working_dir='/app',
                    remove=True, 
                    mem_limit='256m', 
                    network_disabled=True,
                    log_config={'type': 'json-file', 'config': {'max-size': '1k'}}
                )

                stdout = container.decode('utf-8') if container else ''
                return Response({'output': stdout, 'error': ''}, status=status.HTTP_200_OK)
            
            except docker.errors.ContainerError as e:
                stdout = e.stdout.decode('utf-8') if e.stdout else ''
                stderr = e.stderr.decode('utf-8') if e.stderr else f"Compilation or Runtime Error. Exit code: {e.exit_status}"
                
                if not stderr and stdout:
                    stderr = stdout
                    stdout = ""
                    
                return Response({'output': stdout, 'error': stderr}, status=status.HTTP_200_OK)
            
            except docker.errors.ImageNotFound:
                return Response({'error': f"Docker image '{config['image']}' not found. Please pull it first using 'docker pull {config['image']}'."}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
            
            except Exception as e:
                return Response({'error': f'An unexpected error occurred: {str(e)}'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class CodeViewSet(viewsets.ModelViewSet):
    serializer_class = CodeSerializer
    permission_classes = [IsAuthenticated]
    def get_queryset(self): return Code.objects.filter(user=self.request.user).order_by('-created_at')
    def get_serializer_class(self): return CodeCreateSerializer if self.action == 'create' else CodeSerializer
    @action(detail=True, methods=['post'])
    def accept_suggestion(self, request, pk=None):
        submission = get_object_or_404(Code, pk=pk, user=request.user)
        submission.suggestion_accepted = True
        submission.code = request.data.get('code', submission.code)
        submission.analyze_code()
        submission.save()
        return Response(self.get_serializer(submission).data, status=status.HTTP_200_OK)


class SuggestFixAPIView(APIView):
    permission_classes = [IsAuthenticated]
    def _walk_tree(self, node):
        yield node
        for child in node.children: yield from self._walk_tree(child)
    def post(self, request):
        original_code_str = request.data.get('code', '')
        lang_name = request.data.get('language', '')
        function_to_fix = request.data.get('functionName', '')
        if not all([original_code_str, lang_name, function_to_fix]):
            return Response({'error': 'Missing code, language, or functionName.'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            language = LANGUAGES.get(lang_name)
            if not language: return Response({'error': 'Language not configured.'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
            parser = Parser()
            parser.language = language
            tree = parser.parse(bytes(original_code_str, "utf8"))
            buggy_function_node = None
            for node in self._walk_tree(tree.root_node):
                if node.type in ['function_definition', 'method_declaration']:
                    name_node = node.child_by_field_name('name')
                    if lang_name == 'cpp':
                        declarator = node.child_by_field_name('declarator')
                        if declarator: name_node = declarator.child_by_field_name('declarator')
                    if name_node and name_node.text.decode() == function_to_fix:
                        buggy_function_node = node
                        break
            if not buggy_function_node:
                return Response({'suggestion': model_fixer.get_suggestion(original_code_str)})
            buggy_function_text = buggy_function_node.text.decode()
            fixed_function_text = model_fixer.get_suggestion(buggy_function_text)
            start, end = buggy_function_node.start_byte, buggy_function_node.end_byte
            original_code_bytes = original_code_str.encode('utf8')
            new_full_code_bytes = original_code_bytes[:start] + fixed_function_text.encode('utf8') + original_code_bytes[end:]
            return Response({'suggestion': new_full_code_bytes.decode('utf8')}, status=status.HTTP_200_OK)
        except Exception as e:
            print(f"ERROR in SuggestFixAPIView: {e}")
            return Response({'suggestion': model_fixer.get_suggestion(original_code_str)})


class CodeAnalysisAPIView(APIView):
    permission_classes = [IsAuthenticated]
    def post(self, request):
        serializer = CodeAnalysisSerializer(data=request.data)
        if not serializer.is_valid(): return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        data = serializer.validated_data
        issues, _ = analyze_code_with_treesitter(data['code'], data['language'])
        code_id = None
        if data.get('save_submission', True):
            submission = Code.objects.create(
                user=request.user, code=data['code'], language=data['language'],
                title=data.get('title', ''), description=data.get('description', ''),
                issues=issues, issue_count=len(issues), analysis_status='analyzed'
            )
            code_id = submission.id
        response_data = {'success': True, 'language': data['language'], 'issues': issues, 'issue_count': len(issues), 'analysis_status': 'analyzed'}
        if code_id: response_data['code_id'] = code_id
        return Response(response_data, status=status.HTTP_200_OK)


class UserStatsAPIView(APIView):
    permission_classes = [IsAuthenticated]
    def get(self, request):
        submissions = Code.objects.filter(user=request.user)
        total_accepted = submissions.filter(suggestion_accepted=True).count()
        total_offered = submissions.filter(suggestion_accepted__isnull=False).count()
        acceptance_rate = (total_accepted / total_offered * 100) if total_offered > 0 else 0
        issue_counter = Counter()
        for issue_list in submissions.values_list('issues', flat=True):
            if issue_list: issue_counter.update(issue.get('type', 'Unknown') for issue in issue_list)
        today, seven_days_ago = timezone.now().date(), timezone.now().date() - timedelta(days=6)
        daily_issues = submissions.filter(created_at__date__gte=seven_days_ago).annotate(day=TruncDay('created_at')).values('day').annotate(daily_issue_count=Sum('issue_count')).order_by('day')
        daily_map = {item['day'].date(): item['daily_issue_count'] for item in daily_issues}
        progress_labels = [(seven_days_ago + timedelta(days=i)).strftime("%b %d") for i in range(7)]
        progress_data = [daily_map.get(seven_days_ago + timedelta(days=i), 0) for i in range(7)]
        return Response({
            'suggestion_acceptance_rate': round(acceptance_rate),
            'issues_by_type': dict(issue_counter.most_common(5)),
            'progress_over_time': {'labels': progress_labels, 'data': progress_data}
        })
