import React, { useState, useEffect } from 'react';
import MonacoEditor from '@monaco-editor/react';
import { motion, AnimatePresence } from 'framer-motion';
import { ClipboardDocumentIcon, PlayIcon, SparklesIcon, ExclamationTriangleIcon, CheckIcon, BeakerIcon } from '@heroicons/react/24/solid';
import axios from 'axios';

const boilerplate = {
  python: `# This faulty factorial function is missing a base case
def factorial(n):
    return n * factorial(n - 1)

# This will cause a RecursionError when run
print(factorial(5))`,
  cpp: `// This faulty factorial function is missing a base case
#include <iostream>t 

int factorial(int n) {
    return n * factorial(n - 1);
}

// This will cause a segmentation fault (stack overflow) when run
int main() {
    std::cout << factorial(5) << std::endl;
    return 0;
}`
};

const CodeEditor = ({ isDark }) => {
  const [language, setLanguage] = useState('python');
  const [code, setCode] = useState(boilerplate.python);
  const [copyText, setCopyText] = useState('Copy');
  
  const [analysisResult, setAnalysisResult] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  
  const [suggestions, setSuggestions] = useState({});
  const [suggestingIndex, setSuggestingIndex] = useState(null);
  
  const [output, setOutput] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  
  const [fuzzResults, setFuzzResults] = useState(null);
  const [isFuzzing, setIsFuzzing] = useState(false);
  
  const [activeTab, setActiveTab] = useState('analysis');

  useEffect(() => {
    setCode(boilerplate[language]);
    setAnalysisResult(null);
    setSuggestions({});
    setSuggestingIndex(null);
    setOutput('');
    setFuzzResults(null);
    setActiveTab('analysis');
  }, [language]);

  const handleCopy = () => {
    navigator.clipboard.writeText(code);
    setCopyText('Copied!');
    setTimeout(() => setCopyText('Copy'), 2000);
  };

  const handleAnalyze = async () => {
    setActiveTab('analysis');
    setIsLoading(true);
    setAnalysisResult(null);
    setSuggestions({});
    try {
      const token = localStorage.getItem('token');
      const response = await axios.post('http://localhost:8000/services/analyze/', { code, language, save_submission: true, title: `${language} Submission` }, { headers: { 'Authorization': `Bearer ${token}` } });
      setAnalysisResult(response.data);
    } catch (error) {
      setAnalysisResult({ success: false, issues: [{ type: 'Error', message: 'Could not connect to the analysis server.', line: 0 }] });
    } finally {
      setIsLoading(false);
    }
  };

  const handleSuggest = async (issue, index) => {
    setSuggestingIndex(index);
    try {
      const token = localStorage.getItem('token');
      const response = await axios.post('http://localhost:8000/services/suggest/', { code, language, functionName: issue.functionName }, { headers: { 'Authorization': `Bearer ${token}` } });
      setSuggestions(prev => ({...prev, [index]: response.data.suggestion }));
    } catch (error) {
      setSuggestions(prev => ({...prev, [index]: 'Error: Could not get a suggestion.' }));
    } finally {
      setSuggestingIndex(null);
    }
  };
  
  const handleAcceptSuggestion = async (index) => {
    const fixedCode = suggestions[index];
    setCode(fixedCode);
    setAnalysisResult(null);
    setSuggestions({});
    try {
      const token = localStorage.getItem('token');
      await axios.post(`http://localhost:8000/services/codes/${analysisResult.code_id}/accept_suggestion/`, { code: fixedCode }, { headers: { 'Authorization': `Bearer ${token}` } });
    } catch (error) { console.error('Failed to log suggestion acceptance:', error); }
  };

  const handleRunCode = async () => {
    setActiveTab('output');
    setIsRunning(true);
    setOutput('');
    try {
      const token = localStorage.getItem('token');
      const response = await axios.post('http://localhost:8000/services/run/', { code, language }, { headers: { 'Authorization': `Bearer ${token}` } });
      setOutput(response.data.error || response.data.output);
    } catch (error) {
      setOutput('An error occurred while trying to run the code.');
    } finally {
      setIsRunning(false);
    }
  };

  const handleFuzzCode = async () => {
    setActiveTab('fuzzing');
    setIsFuzzing(true);
    setFuzzResults(null);
    try {
      const token = localStorage.getItem('token');
      
      // Check if we have analysis results with issues
      const hasIssues = analysisResult && analysisResult.issues && analysisResult.issues.length > 0;
      const issues = hasIssues ? analysisResult.issues : [];
      
      console.log('Fuzzing with issues:', hasIssues, issues);
      
      const response = await axios.post(
        'http://localhost:8000/services/fuzz/',
        { 
          code, 
          language, 
          fuzz_type: 'auto', 
          save_results: true,
          has_issues: hasIssues,  // NEW: Pass issue information
          issues: issues           // NEW: Pass actual issues
        },
        { headers: { 'Authorization': `Bearer ${token}` } }
      );
      console.log('Fuzz response:', response.data);
      setFuzzResults(response.data);
    } catch (error) {
      console.error('Fuzz error:', error);
      setFuzzResults({ error: error.response?.data?.error || 'Fuzzing failed. Please try again.' });
    } finally {
      setIsFuzzing(false);
    }
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="p-4 sm:p-6 lg:p-8 h-[calc(100vh-4rem)] flex flex-col">
      <div className="flex flex-col sm:flex-row justify-between items-center mb-4 flex-shrink-0">
        <h1 className="text-3xl font-bold mb-4 sm:mb-0">Code Editor</h1>
        <div className="flex items-center space-x-2 sm:space-x-4">
          <select value={language} onChange={(e) => setLanguage(e.target.value)} className="p-2 rounded-lg bg-white dark:bg-secondary-dark border border-gray-300 dark:border-border-dark focus:outline-none focus:ring-2 focus:ring-accent">
            <option value="python">Python</option>
            <option value="cpp">C++</option>
          </select>
          <button onClick={handleCopy} className="flex items-center space-x-2 px-3 py-2 rounded-lg bg-gray-200 dark:bg-gray-700 hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors"><ClipboardDocumentIcon className="w-5 h-5" /> <span>{copyText}</span></button>
          <button onClick={handleAnalyze} disabled={isLoading} className="flex items-center space-x-2 px-3 py-2 rounded-lg text-white bg-blue-500 hover:bg-blue-600 transition-colors disabled:bg-gray-400"><ExclamationTriangleIcon className="w-5 h-5" /> <span>{isLoading ? 'Analyzing...' : 'Analyze'}</span></button>
          <button onClick={handleRunCode} disabled={isRunning} className="flex items-center space-x-2 px-3 py-2 rounded-lg text-white bg-green-500 hover:bg-green-600 transition-colors disabled:bg-gray-400"><PlayIcon className="w-5 h-5" /> <span>{isRunning ? 'Running...' : 'Run'}</span></button>
          <button onClick={handleFuzzCode} disabled={isFuzzing} className="flex items-center space-x-2 px-3 py-2 rounded-lg text-white bg-purple-500 hover:bg-purple-600 transition-colors disabled:bg-gray-400"><BeakerIcon className="w-5 h-5" /> <span>{isFuzzing ? 'Fuzzing...' : 'Fuzz Test'}</span></button>
        </div>
      </div>
      <div className="flex-grow flex flex-col lg:flex-row gap-6 min-h-0">
        <div className="lg:w-2/3 flex-grow rounded-xl overflow-hidden shadow-2xl border border-gray-200 dark:border-border-dark">
          <MonacoEditor height="100%" language={language} theme={isDark ? 'vs-dark' : 'vs'} value={code} onChange={(value) => setCode(value || '')} options={{ fontSize: 14, minimap: { enabled: true }, scrollBeyondLastLine: false, automaticLayout: true }} />
        </div>
        <div className="lg:w-1/3 flex flex-col bg-white dark:bg-secondary-dark rounded-xl shadow-md border border-gray-200 dark:border-border-dark">
          <div className="flex border-b border-gray-200 dark:border-gray-700">
            <button onClick={() => setActiveTab('analysis')} className={`flex-1 p-3 font-semibold ${activeTab === 'analysis' ? 'text-blue-500 border-b-2 border-blue-500' : 'text-gray-500'}`}>Analysis</button>
            <button onClick={() => setActiveTab('output')} className={`flex-1 p-3 font-semibold ${activeTab === 'output' ? 'text-green-500 border-b-2 border-green-500' : 'text-gray-500'}`}>Output</button>
            <button onClick={() => setActiveTab('fuzzing')} className={`flex-1 p-3 font-semibold ${activeTab === 'fuzzing' ? 'text-purple-500 border-b-2 border-purple-500' : 'text-gray-500'}`}>Fuzzing</button>
          </div>
          <div className="flex-grow p-6 overflow-y-auto">
            {activeTab === 'analysis' && (
              <div>
                {isLoading && <p className="text-center">Analyzing...</p>}
                {!isLoading && !analysisResult && <p className="text-center text-gray-500">Click "Analyze" to check your code.</p>}
                {analysisResult && (analysisResult.issues?.length > 0 ? (
                  <ul className="space-y-4">
                    {analysisResult.issues.map((issue, index) => (
                      <li key={index} className="p-3 rounded-lg bg-red-50 dark:bg-red-500/20">
                        <div className="flex items-start">
                          <ExclamationTriangleIcon className="w-6 h-6 mr-3 text-red-500 flex-shrink-0 mt-1" />
                          <div>
                            <p className="font-semibold text-red-700 dark:text-red-400">{issue.type} <span className="font-normal text-gray-500 dark:text-gray-400">- Line {issue.line}</span></p>
                            <p className="text-gray-700 dark:text-gray-300">{issue.message}</p>
                          </div>
                        </div>
                        {issue.functionName && !suggestions[index] && (
                          <div className="mt-3 flex justify-end">
                            <motion.button onClick={() => handleSuggest(issue, index)} disabled={suggestingIndex === index} className="flex items-center justify-center text-sm space-x-2 px-3 py-1 rounded-md text-white bg-purple-500 hover:bg-purple-600 disabled:bg-purple-400 w-36 h-8">
                              {suggestingIndex === index ? (<div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>) : (<><SparklesIcon className="w-4 h-4" /><span>Suggest Fix</span></>)}
                            </motion.button>
                          </div>
                        )}
                        <AnimatePresence>
                          {suggestions[index] && (
                            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="mt-3 overflow-hidden">
                              <div className="p-3 rounded-b-lg border-t border-red-200 dark:border-red-500/30">
                                <h3 className="font-semibold text-purple-800 dark:text-purple-300 mb-2">AI Suggestion:</h3>
                                <div className="text-sm bg-white dark:bg-black/20 p-2 rounded"><pre className="whitespace-pre-wrap font-mono"><code>{suggestions[index]}</code></pre></div>
                                <div className="mt-3 flex justify-end space-x-2">
                                  <button onClick={() => setSuggestions(p => ({...p, [index]: null}))} className="px-3 py-1 text-sm rounded-md hover:bg-gray-200 dark:hover:bg-gray-600">Dismiss</button>
                                  <button onClick={() => handleAcceptSuggestion(index)} className="px-3 py-1 text-sm rounded-md text-white bg-green-500 hover:bg-green-600 flex items-center"><CheckIcon className="w-4 h-4 mr-1" /> Accept</button>
                                </div>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </li>
                    ))}
                  </ul>
                ) : (<p className="text-center text-green-600 dark:text-green-400">No issues found.</p>))}
              </div>
            )}
            {activeTab === 'output' && (
              <div>
                {isRunning && <p className="text-center">Running code...</p>}
                {!isRunning && !output && <p className="text-center text-gray-500">Click "Run" to see the code's output.</p>}
                {output && (<pre className="text-sm whitespace-pre-wrap font-mono bg-gray-100 dark:bg-black/40 p-4 rounded-md"><code>{output}</code></pre>)}
              </div>
            )}
            {activeTab === 'fuzzing' && (
              <div>
                {isFuzzing && (
                  <div className="text-center">
                    <div className="inline-block w-8 h-8 border-4 border-purple-500 border-t-transparent rounded-full animate-spin mb-2"></div>
                    <p>Running fuzz tests{fuzzResults?.ai_powered && ' with AI edge cases'}...</p>
                  </div>
                )}
                {!isFuzzing && !fuzzResults && <p className="text-center text-gray-500">Click "Fuzz Test" to generate and run test cases.</p>}
                {fuzzResults && fuzzResults.error && (
                  <div className="p-4 bg-red-50 dark:bg-red-900/20 rounded-lg">
                    <p className="text-red-600 font-semibold">Error:</p>
                    <p className="text-red-500 text-sm">{fuzzResults.error}</p>
                  </div>
                )}
                {fuzzResults && !fuzzResults.error && fuzzResults.analysis && (
                  <div className="space-y-4">
                    {fuzzResults.ai_powered && (
                      <div className="p-2 bg-purple-50 dark:bg-purple-900/20 rounded border border-purple-200 dark:border-purple-700">
                        <p className="text-xs text-purple-700 dark:text-purple-300 flex items-center">
                          <SparklesIcon className="w-4 h-4 mr-1" />
                          AI-Powered Edge Case Testing
                        </p>
                      </div>
                    )}
                    <div className="p-4 bg-gradient-to-r from-purple-50 to-blue-50 dark:from-purple-900/20 dark:to-blue-900/20 rounded-lg border border-purple-200 dark:border-purple-700">
                      <h3 className="font-bold text-lg mb-3 text-purple-700 dark:text-purple-300">Test Summary</h3>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="bg-white dark:bg-gray-800 p-3 rounded-lg shadow-sm">
                          <p className="text-xs text-gray-500 dark:text-gray-400">Total Tests</p>
                          <p className="text-2xl font-bold text-gray-800 dark:text-white">{fuzzResults.analysis.total_tests}</p>
                        </div>
                        <div className="bg-white dark:bg-gray-800 p-3 rounded-lg shadow-sm">
                          <p className="text-xs text-gray-500 dark:text-gray-400">Pass Rate</p>
                          <p className="text-2xl font-bold text-green-600">{fuzzResults.analysis.pass_rate}%</p>
                        </div>
                        <div className="bg-white dark:bg-gray-800 p-3 rounded-lg shadow-sm">
                          <p className="text-xs text-gray-500 dark:text-gray-400">Passed</p>
                          <p className="text-2xl font-bold text-green-600">{fuzzResults.analysis.passed}</p>
                        </div>
                        <div className="bg-white dark:bg-gray-800 p-3 rounded-lg shadow-sm">
                          <p className="text-xs text-gray-500 dark:text-gray-400">Failed</p>
                          <p className="text-2xl font-bold text-red-600">{fuzzResults.analysis.failed}</p>
                        </div>
                      </div>
                    </div>
                    
                    {fuzzResults.analysis.issues && fuzzResults.analysis.issues.length > 0 && (
                      <div>
                        <h3 className="font-semibold mb-3 text-red-700 dark:text-red-400 flex items-center">
                          <ExclamationTriangleIcon className="w-5 h-5 mr-2" />
                          Issues Found ({fuzzResults.analysis.issues.length})
                        </h3>
                        <ul className="space-y-2 max-h-96 overflow-y-auto">
                          {fuzzResults.analysis.issues.map((issue, idx) => (
                            <li key={idx} className="p-3 bg-red-50 dark:bg-red-900/20 rounded-lg border border-red-200 dark:border-red-800">
                              <div className="flex items-start">
                                <div className="bg-red-500 text-white rounded-full w-6 h-6 flex items-center justify-center text-xs font-bold mr-3 flex-shrink-0">
                                  {issue.test_id}
                                </div>
                                <div className="flex-grow">
                                  <p className="text-xs text-gray-500 dark:text-gray-400">Input:</p>
                                  <p className="font-mono text-sm mb-1 text-gray-800 dark:text-gray-200">{issue.input}</p>
                                  <p className="text-xs text-gray-500 dark:text-gray-400">Error:</p>
                                  <p className="text-sm text-red-600 dark:text-red-400">{issue.error}</p>
                                </div>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    
                    {(!fuzzResults.analysis.issues || fuzzResults.analysis.issues.length === 0) && (
                      <div className="p-4 bg-green-50 dark:bg-green-900/20 rounded-lg border border-green-200 dark:border-green-800">
                        <div className="flex items-center justify-center">
                          <CheckIcon className="w-6 h-6 text-green-600 mr-2" />
                          <p className="text-center text-green-600 dark:text-green-400 font-semibold">All fuzz tests passed! No issues detected.</p>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
};

export default CodeEditor;
