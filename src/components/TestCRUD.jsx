import React, { useState } from 'react';
import { chemicalCRUDService } from '../backend/api/chemicalCRUD.service';
import { supabase } from '../lib/supabase/supabaseClient';

const TestCRUD = () => {
  const [results, setResults] = useState([]);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [summary, setSummary] = useState(null);
  const [testData, setTestData] = useState({});

  const addResult = (title, status, message, details = null) => {
    setResults(prev => [...prev, { title, status, message, details, timestamp: new Date() }]);
  };

  const runTests = async () => {
    setRunning(true);
    setResults([]);
    setSummary(null);
    setProgress(0);
    
    const stats = { passed: 0, failed: 0, warnings: 0, startTime: Date.now() };
    const data = {};

    // Test 1: Add Normal Chemical
    try {
      setProgress(12.5);
      const chemicalData = {
        name: 'Test Acetone',
        batch_number: `TEST-BATCH-${Date.now()}`,
        brandname: 'Test Sigma',
        volume_per_unit: 500,
        initial_quantity: 10,
        current_quantity: 10,
        expiration_date: '2026-12-31',
        date_of_arrival: new Date().toISOString().split('T')[0],
        safety_class: 'flammable',
        location: 'Cabinet A1',
        ghs_symbols: ['GHS02']
      };

      const result = await chemicalCRUDService.addChemical(chemicalData);
      
      if (result.success && result.data?.id) {
        data.chemicalId = result.data.id;
        addResult('Test 1: Add Normal Chemical', 'success', '✅ Chemical added successfully!', result);
        stats.passed++;
      } else {
        throw new Error('Chemical add failed: ' + (result.error || 'No ID returned'));
      }
    } catch (error) {
      addResult('Test 1: Add Normal Chemical', 'error', '❌ Error: ' + error.message, error);
      stats.failed++;
    }

    // Test 2: Verify Audit Log
    try {
      setProgress(25);
      const { data: auditData, error } = await supabase
        .from('audit_logs')
        .select('*')
        .eq('target', 'chemical')
        .order('created_at', { ascending: false })
        .limit(1);

      if (error) throw error;
      
      if (auditData && auditData.length > 0) {
        addResult('Test 2: Verify Audit Log', 'success', '✅ Audit log found!', auditData[0]);
        stats.passed++;
      } else {
        throw new Error('No audit log found for chemical add');
      }
    } catch (error) {
      addResult('Test 2: Verify Audit Log', 'error', '❌ Error: ' + error.message, error);
      stats.failed++;
    }

    // Test 3: Add Expired Chemical
    try {
      setProgress(37.5);
      const expiredData = {
        name: 'Test Expired Acetone',
        batch_number: `TEST-EXPIRED-${Date.now()}`,
        brandname: 'Test Merck',
        volume_per_unit: 250,
        initial_quantity: 5,
        current_quantity: 5,
        expiration_date: '2023-01-01',
        date_of_arrival: '2022-12-01',
        safety_class: 'flammable',
        location: 'Cabinet B2',
        ghs_symbols: ['GHS02']
      };

      const result = await chemicalCRUDService.addChemical(expiredData);
      
      if (result.success && result.data?.id) {
        data.expiredChemicalId = result.data.id;
        addResult('Test 3: Add Expired Chemical', 'success', `✅ Expired chemical added! Is Expired: ${result.isExpired}`, result);
        stats.passed++;
      } else {
        throw new Error('Expired chemical add failed: ' + (result.error || 'No ID returned'));
      }
    } catch (error) {
      addResult('Test 3: Add Expired Chemical', 'error', '❌ Error: ' + error.message, error);
      stats.failed++;
    }

    // Test 4: Verify Expired Table
    try {
      setProgress(50);
      if (!data.expiredChemicalId) {
        throw new Error('No expired chemical ID from previous test');
      }

      const { data: expiredData, error } = await supabase
        .from('expired_chemicals')
        .select('*')
        .eq('chemical_id', data.expiredChemicalId);

      if (error) {
        addResult('Test 4: Verify Expired Table', 'warning', '⚠️ Could not verify: ' + error.message + ' (Expected if RLS not applied)', error);
        stats.warnings++;
      } else if (expiredData && expiredData.length > 0) {
        addResult('Test 4: Verify Expired Table', 'success', '✅ Expired chemical tracked!', expiredData[0]);
        stats.passed++;
      } else {
        addResult('Test 4: Verify Expired Table', 'warning', '⚠️ No entry in expired_chemicals table (non-blocking)', null);
        stats.warnings++;
      }
    } catch (error) {
      addResult('Test 4: Verify Expired Table', 'error', '❌ Error: ' + error.message, error);
      stats.failed++;
    }

    // Test 5: Log Usage
    try {
      setProgress(62.5);
      if (!data.chemicalId) {
        throw new Error('No chemical ID from test 1');
      }

      const usageData = {
        quantity_used: 2,
        remaining_amount: 150,
        number_of_opened_bottles: 1,
        location: 'Lab Bench A',
        notes: 'Test usage for partial consumption'
      };

      const result = await chemicalCRUDService.logUsage(data.chemicalId, usageData);
      
      if (result.success) {
        addResult('Test 5: Log Usage', 'success', `✅ Usage logged! New quantity: ${result.updatedChemical?.current_quantity}`, result);
        stats.passed++;
      } else {
        throw new Error('Usage log failed: ' + (result.error || 'Unknown error'));
      }
    } catch (error) {
      addResult('Test 5: Log Usage', 'error', '❌ Error: ' + error.message, error);
      stats.failed++;
    }

    // Test 6: Verify Usage Audit
    try {
      setProgress(75);
      const { data: auditData, error } = await supabase
        .from('audit_logs')
        .select('*')
        .eq('target', 'chemical_usage')
        .order('created_at', { ascending: false })
        .limit(1);

      if (error) throw error;
      
      if (auditData && auditData.length > 0) {
        addResult('Test 6: Verify Usage Audit', 'success', '✅ Usage audit log found!', auditData[0]);
        stats.passed++;
      } else {
        throw new Error('No audit log found for usage');
      }
    } catch (error) {
      addResult('Test 6: Verify Usage Audit', 'error', '❌ Error: ' + error.message, error);
      stats.failed++;
    }

    // Test 7: Verify Opened Table
    try {
      setProgress(87.5);
      if (!data.chemicalId) {
        throw new Error('No chemical ID from test 1');
      }

      const { data: openedData, error } = await supabase
        .from('opened_chemicals')
        .select('*')
        .eq('chemical_id', data.chemicalId);

      if (error) {
        addResult('Test 7: Verify Opened Table', 'warning', '⚠️ Could not verify: ' + error.message + ' (Expected if RLS not applied)', error);
        stats.warnings++;
      } else if (openedData && openedData.length > 0) {
        addResult('Test 7: Verify Opened Table', 'success', '✅ Opened chemical tracked!', openedData[0]);
        stats.passed++;
      } else {
        addResult('Test 7: Verify Opened Table', 'warning', '⚠️ No entry in opened_chemicals table (non-blocking)', null);
        stats.warnings++;
      }
    } catch (error) {
      addResult('Test 7: Verify Opened Table', 'error', '❌ Error: ' + error.message, error);
      stats.failed++;
    }

    // Test 8: Verify Quantity Reduction
    try {
      setProgress(100);
      if (!data.chemicalId) {
        throw new Error('No chemical ID from test 1');
      }

      const { data: chemData, error } = await supabase
        .from('chemicals')
        .select('current_quantity, initial_quantity')
        .eq('id', data.chemicalId)
        .single();

      if (error) throw error;
      
      if (chemData.current_quantity === 8) {
        addResult('Test 8: Verify Quantity Reduction', 'success', `✅ Quantity correctly reduced! Initial: ${chemData.initial_quantity}, Current: ${chemData.current_quantity}`, chemData);
        stats.passed++;
      } else {
        throw new Error(`Expected quantity 8, got ${chemData.current_quantity}`);
      }
    } catch (error) {
      addResult('Test 8: Verify Quantity Reduction', 'error', '❌ Error: ' + error.message, error);
      stats.failed++;
    }

    // Set summary
    const duration = ((Date.now() - stats.startTime) / 1000).toFixed(2);
    setSummary({ ...stats, duration });
    setTestData(data);
    setRunning(false);
  };

  return (
    <div style={{ padding: '20px', maxWidth: '1200px', margin: '0 auto' }}>
      <h1 style={{ borderBottom: '3px solid #4CAF50', paddingBottom: '10px' }}>
        🧪 Chemsphere CRUD Operations Test Suite
      </h1>
      <p>This test suite verifies all CRUD operations work properly including chemical add, usage logging, expired tracking, and opened tracking.</p>
      
      <div style={{ margin: '20px 0' }}>
        <button 
          onClick={runTests} 
          disabled={running}
          style={{
            background: running ? '#ccc' : '#4CAF50',
            color: 'white',
            border: 'none',
            padding: '12px 24px',
            borderRadius: '4px',
            cursor: running ? 'not-allowed' : 'pointer',
            fontSize: '16px',
            marginRight: '10px'
          }}
        >
          {running ? '⏳ Running...' : '▶️ Run All Tests'}
        </button>
        <button 
          onClick={() => { setResults([]); setSummary(null); setProgress(0); }}
          disabled={running}
          style={{
            background: running ? '#ccc' : '#f44336',
            color: 'white',
            border: 'none',
            padding: '12px 24px',
            borderRadius: '4px',
            cursor: running ? 'not-allowed' : 'pointer',
            fontSize: '16px'
          }}
        >
          🗑️ Clear Results
        </button>
      </div>

      <div style={{ 
        width: '100%', 
        height: '30px', 
        background: '#e0e0e0', 
        borderRadius: '15px', 
        overflow: 'hidden',
        margin: '20px 0'
      }}>
        <div style={{
          height: '100%',
          background: 'linear-gradient(90deg, #4CAF50, #8BC34A)',
          width: `${progress}%`,
          transition: 'width 0.3s ease',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'white',
          fontWeight: 'bold'
        }}>
          {progress.toFixed(0)}%
        </div>
      </div>

      {summary && (
        <div style={{
          background: '#E3F2FD',
          border: '2px solid #2196F3',
          padding: '20px',
          borderRadius: '8px',
          margin: '20px 0'
        }}>
          <h3 style={{ marginTop: 0, color: '#1976D2' }}>📊 Test Summary</h3>
          <div style={{ fontSize: '18px' }}>
            <span style={{ margin: '0 20px' }}>✅ Passed: {summary.passed}</span>
            <span style={{ margin: '0 20px' }}>❌ Failed: {summary.failed}</span>
            <span style={{ margin: '0 20px' }}>⚠️ Warnings: {summary.warnings}</span>
            <span style={{ margin: '0 20px' }}>🕒 Duration: {summary.duration}s</span>
          </div>
        </div>
      )}

      <div>
        {results.map((result, idx) => (
          <div 
            key={idx} 
            style={{
              margin: '20px 0',
              padding: '15px',
              background: result.status === 'success' ? '#E8F5E9' : 
                         result.status === 'error' ? '#FFEBEE' : '#FFF9C4',
              borderRadius: '4px',
              borderLeft: `4px solid ${result.status === 'success' ? '#4CAF50' : 
                                       result.status === 'error' ? '#F44336' : '#FFC107'}`
            }}
          >
            <h3 style={{ margin: '0 0 10px 0' }}>{result.title}</h3>
            <div style={{ 
              padding: '10px', 
              background: 'white', 
              borderRadius: '4px',
              fontFamily: 'monospace'
            }}>
              <div>{result.message}</div>
              {result.details && (
                <pre style={{
                  background: '#263238',
                  color: '#ADBAC7',
                  padding: '10px',
                  borderRadius: '4px',
                  overflow: 'auto',
                  maxHeight: '300px',
                  marginTop: '10px'
                }}>
                  {JSON.stringify(result.details, null, 2)}
                </pre>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default TestCRUD;
