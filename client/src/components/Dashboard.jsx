import {React, useEffect, useState} from 'react';
import { Bar, Line } from 'react-chartjs-2';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
  PointElement,
  LineElement,
} from 'chart.js';
import { motion } from 'framer-motion';
import { ChartBarIcon, ChartPieIcon, PresentationChartLineIcon } from '@heroicons/react/24/outline';
import axios from 'axios';

// Register Chart.js components
ChartJS.register(
  CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend, PointElement, LineElement
);

const Dashboard = () => {
  // State for stats and chart data
  const [stats, setStats] = useState(null);
  const [errorFrequencyData, setErrorFrequencyData] = useState(null);
  const [progressOverTimeData, setProgressOverTimeData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchStats = async () => {
      try {
        const token = localStorage.getItem('token');
        const response = await axios.get('http://localhost:8000/services/stats/', {
          headers: { Authorization: `Bearer ${token}` }
        });
        const fetchedStats = response.data;
        setStats(fetchedStats);

        // --- Process data for charts ---

        // 1. Error Frequency Chart (Bar Chart)
        const errorData = fetchedStats.issues_by_type;
        const errorLabels = Object.keys(errorData);
        const errorCounts = Object.values(errorData);
        
        setErrorFrequencyData({
          labels: errorLabels,
          datasets: [{
            label: 'Errors',
            data: errorCounts,
            backgroundColor: 'rgba(59, 130, 246, 0.6)',
            borderColor: 'rgba(59, 130, 246, 1)',
            borderWidth: 1,
            borderRadius: 5,
          }],
        });

        // 2. Progress Over Time Chart (Line Chart)
        const progressData = fetchedStats.progress_over_time;
        setProgressOverTimeData({
          labels: progressData.labels,
          datasets: [{
            label: 'Issues Found',
            data: progressData.data,
            fill: true,
            backgroundColor: 'rgba(239, 68, 68, 0.1)',
            borderColor: 'rgba(239, 68, 68, 1)',
            tension: 0.4,
          }],
        });

      } catch (error) {
        console.error("Failed to fetch dashboard stats:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchStats();
  }, []);

  // Animation variants
  const containerVariants = { hidden: { opacity: 0 }, visible: { opacity: 1, transition: { staggerChildren: 0.15 } } };
  const itemVariants = { hidden: { opacity: 0, y: 20 }, visible: { opacity: 1, y: 0, transition: { type: 'spring' } } };

  // Chart options
  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { display: false } },
    scales: {
      y: { beginAtZero: true, ticks: { color: '#888', precision: 0 }, grid: { color: 'rgba(136, 136, 136, 0.1)' } },
      x: { ticks: { color: '#888' }, grid: { display: false } },
    },
  };

  if (loading) {
    return <div className="p-8 text-center">Loading dashboard...</div>;
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 animate-fade-in">
      <motion.h1
        initial={{ opacity: 0, x: -20 }}
        animate={{ opacity: 1, x: 0 }}
        className="text-3xl font-bold mb-8 text-gray-900 dark:text-white"
      >
        Dashboard
      </motion.h1>

      <motion.div
        className="grid grid-cols-1 lg:grid-cols-3 gap-6"
        variants={containerVariants}
        initial="hidden"
        animate="visible"
      >
        {/* Main Chart Card: Progress */}
        <motion.div
          variants={itemVariants}
          className="lg:col-span-2 p-6 bg-white dark:bg-secondary-dark rounded-xl shadow-md border border-gray-200 dark:border-border-dark hover:shadow-xl transition-shadow duration-300"
        >
          <h2 className="flex items-center text-xl font-semibold mb-4">
            <PresentationChartLineIcon className="w-6 h-6 mr-2 text-red-500" /> Issues Over Last 7 Days
          </h2>
          <div className="h-96">
            {progressOverTimeData ? <Line data={progressOverTimeData} options={chartOptions} /> : <p>Not enough data.</p>}
          </div>
        </motion.div>

        {/* Side Cards */}
        <motion.div variants={itemVariants} className="lg:col-span-1 flex flex-col gap-6">
          {/* Error Frequency Card */}
          <div className="p-6 bg-white dark:bg-secondary-dark rounded-xl shadow-md border border-gray-200 dark:border-border-dark hover:shadow-xl transition-shadow duration-300">
            <h2 className="flex items-center text-xl font-semibold mb-4">
              <ChartBarIcon className="w-6 h-6 mr-2 text-accent" /> Common Error Types
            </h2>
            <div className="h-48">
              {errorFrequencyData ? <Bar data={errorFrequencyData} options={chartOptions} /> : <p>No issues recorded yet.</p>}
            </div>
          </div>

          {/* Suggestion Rate Card */}
          <div className="p-6 bg-white dark:bg-secondary-dark rounded-xl shadow-md border border-gray-200 dark:border-border-dark hover:shadow-xl transition-shadow duration-300 flex-grow flex flex-col">
            <h2 className="flex items-center text-xl font-semibold mb-2">
              <ChartPieIcon className="w-6 h-6 mr-2 text-green-500" /> Suggestion Acceptance
            </h2>
            <div className="flex-grow flex items-center justify-center">
              <p className="text-7xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-green-400 to-blue-500">
                {stats?.suggestion_acceptance_rate || 0}%
              </p>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </div>
  );
};

export default Dashboard;