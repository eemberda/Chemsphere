// DatabaseContext.jsx - Event-Driven with Real-Time Updates
import { createContext, useState, useEffect } from 'react';
import { supabase } from '../lib/supabase/supabaseClient';
import {
  getChemicals,
  addChemical,
  getEquipment,
  addUsageLog,
  getUsageLogs,
  getAuditLogs,
  addAuditLog
} from '../services/database';

export const DatabaseContext = createContext();

// Small utility: deep-equal via JSON stringify for plain objects/arrays
const deepEqual = (a, b) => {
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
};

// Normalize keys from snake_case to camelCase recursively for realtime payloads
const normalizeRecord = (input) => {
  if (input === null || input === undefined) return input;
  if (Array.isArray(input)) return input.map(item => normalizeRecord(item));
  if (typeof input !== 'object') return input;

  const result = {};
  for (const [key, value] of Object.entries(input)) {
    const camelKey = key.replace(/_([a-z])/g, (g) => g[1].toUpperCase());
    result[camelKey] = normalizeRecord(value);
  }
  return result;
};

export function DatabaseProvider({ children }) {
  const [chemicals, setChemicals] = useState([]);
  const [equipment, setEquipment] = useState([]);
  const [usageLogs, setUsageLogs] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  

  // ✅ Fetch chemicals (one-time)
  const fetchChemicals = async () => {
    try {
      setError(null);
      const result = await getChemicals();
      const data = Array.isArray(result) ? result : (result?.data || []);
      setChemicals(data);
      return data;
    } catch (err) {
      console.error('Error fetching chemicals:', err);
      setError('Failed to fetch chemicals.');
      return [];
    }
  };

  // ✅ Fetch equipment (one-time)
  const fetchEquipment = async () => {
    try {
      const result = await getEquipment();
      const data = Array.isArray(result) ? result : (result?.data || []);
      setEquipment(data);
      return data;
    } catch (err) {
      console.error('Error fetching equipment:', err);
      setError('Failed to fetch equipment.');
      return [];
    }
  };

  // ✅ Fetch usage logs (one-time)
  const fetchUsageLogs = async () => {
    try {
      const result = await getUsageLogs();
      const data = Array.isArray(result) ? result : (result?.data || []);
      setUsageLogs(data);
      return data;
    } catch (err) {
      console.error('Error fetching usage logs:', err);
      return [];
    }
  };

  // ✅ Fetch audit logs (one-time)
  const fetchAuditLogs = async () => {
    try {
      const result = await getAuditLogs();
      const data = Array.isArray(result) ? result : (result?.data || []);
      setAuditLogs(data);
      return data;
    } catch (err) {
      console.error('Error fetching audit logs:', err);
      return [];
    }
  };

  // ✅ Add new audit log
  const addAuditLogEntry = async (logData) => {
    try {
      const result = await addAuditLog(logData);
      // Real-time will handle the update automatically
      return result;
    } catch (err) {
      console.error('Error adding audit log:', err);
      throw err;
    }
  };

  // ✅ Initial load (once on mount)
  useEffect(() => {
    async function loadData() {
      try {
        setLoading(true);
        setError(null);

        // Fetch all data in parallel
        await Promise.all([
          fetchChemicals(),
          fetchEquipment(),
          fetchUsageLogs(),
          fetchAuditLogs()
        ]);
      } catch (err) {
        console.error('Error fetching data:', err);
        setError('Failed to load data.');
      } finally {
        setLoading(false);
      }
    }

    loadData();
  }, []);

  // ✅ Set up real-time subscription for chemicals with debounce
  useEffect(() => {
    console.log('Setting up real-time subscription for chemicals...');
    
    let updateTimeout;
    const pendingUpdates = new Map();
    
    const processUpdates = () => {
      if (pendingUpdates.size === 0) return;
      
      const updates = Array.from(pendingUpdates.values());
      pendingUpdates.clear();
      
      console.log('🔄 Processing', updates.length, 'chemical updates');
      
      setChemicals(prev => {
        let result = [...prev];

        for (const { type, payload } of updates) {
          const newRec = payload.new ? normalizeRecord(payload.new) : null;
          const oldRec = payload.old ? normalizeRecord(payload.old) : null;

          if (type === 'INSERT') {
            console.log('➕ INSERT chemical:', newRec?.id, newRec?.name);
            if (!result.some(r => r.id === newRec.id)) {
              result = [newRec, ...result];
              console.log('✅ Chemical added to state');
            } else {
              console.log('⚠️ Chemical already exists in state, skipping');
            }
          } else if (type === 'UPDATE') {
            console.log('📝 UPDATE chemical:', newRec?.id, newRec?.name);
            const idx = result.findIndex(r => r.id === newRec.id);
            if (idx !== -1) {
              if (!deepEqual(result[idx], newRec)) {
                result[idx] = newRec;
                console.log('✅ Chemical updated in state');
              }
            } else {
              result = [newRec, ...result];
              console.log('✅ Chemical added to state (was missing)');
            }
          } else if (type === 'DELETE') {
            console.log('🗑️ DELETE chemical:', oldRec?.id, oldRec?.name);
            if (oldRec && result.some(r => r.id === oldRec.id)) {
              result = result.filter(chem => chem.id !== oldRec.id);
              console.log('✅ Chemical removed from state');
            }
          }
        }

        if (deepEqual(result, prev)) return prev;
        console.log('📊 Chemical state updated. Total chemicals:', result.length);
        return result;
      });
    };
    
    const chemicalsSubscription = supabase
      .channel('chemicals-realtime-context')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'chemicals'
        },
        (payload) => {
          console.log('🔔 Chemicals change (context):', payload.eventType, 'ID:', payload.new?.id || payload.old?.id);
          
          // Queue update instead of applying immediately
          pendingUpdates.set(payload.new?.id || payload.old?.id, {
            type: payload.eventType,
            payload
          });
          
          // Debounce: batch updates within 100ms window
          clearTimeout(updateTimeout);
          updateTimeout = setTimeout(() => {
            console.log('📦 Processing batched chemical updates:', pendingUpdates.size, 'items');
            processUpdates();
          }, 100);
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          console.log('✅ Real-time active for chemicals (context)');
        }
      });

    return () => {
      clearTimeout(updateTimeout);
      chemicalsSubscription.unsubscribe();
    };
  }, []);

  // ✅ Set up real-time subscription for equipment with debounce
  useEffect(() => {
    console.log('Setting up real-time subscription for equipment...');
    
    let updateTimeout;
    const pendingUpdates = new Map();
    
    const processUpdates = () => {
      if (pendingUpdates.size === 0) return;
      
      const updates = Array.from(pendingUpdates.values());
      pendingUpdates.clear();
      
      console.log('🔄 Processing', updates.length, 'equipment updates');
      
      setEquipment(prev => {
        let result = [...prev];

        for (const { type, payload } of updates) {
          const newRec = payload.new ? normalizeRecord(payload.new) : null;
          const oldRec = payload.old ? normalizeRecord(payload.old) : null;

          if (type === 'INSERT') {
            console.log('➕ INSERT equipment:', newRec?.id, newRec?.name);
            if (!result.some(r => r.id === newRec.id)) {
              result = [newRec, ...result];
              console.log('✅ Equipment added to state');
            } else {
              console.log('⚠️ Equipment already exists in state, skipping');
            }
          } else if (type === 'UPDATE') {
            console.log('📝 UPDATE equipment:', newRec?.id, newRec?.name);
            const idx = result.findIndex(r => r.id === newRec.id);
            if (idx !== -1) {
              if (!deepEqual(result[idx], newRec)) {
                result[idx] = newRec;
                console.log('✅ Equipment updated in state');
              }
            } else {
              result = [newRec, ...result];
              console.log('✅ Equipment added to state (was missing)');
            }
          } else if (type === 'DELETE') {
            console.log('🗑️ DELETE equipment:', oldRec?.id, oldRec?.name);
            if (oldRec && result.some(r => r.id === oldRec.id)) {
              result = result.filter(eq => eq.id !== oldRec.id);
              console.log('✅ Equipment removed from state');
            }
          }
        }

        if (deepEqual(result, prev)) return prev;
        console.log('📊 Equipment state updated. Total equipment:', result.length);
        return result;
      });
    };
    
    const equipmentSubscription = supabase
      .channel('equipment-realtime-context')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'equipment'
        },
        (payload) => {
          console.log('🔔 Equipment change (context):', payload.eventType, 'ID:', payload.new?.id || payload.old?.id);
          
          // Queue update instead of applying immediately
          pendingUpdates.set(payload.new?.id || payload.old?.id, {
            type: payload.eventType,
            payload
          });
          
          // Debounce: batch updates within 100ms window
          clearTimeout(updateTimeout);
          updateTimeout = setTimeout(() => {
            console.log('📦 Processing batched equipment updates:', pendingUpdates.size, 'items');
            processUpdates();
          }, 100);
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          console.log('✅ Real-time active for equipment (context)');
        }
      });

    return () => {
      clearTimeout(updateTimeout);
      equipmentSubscription.unsubscribe();
    };
  }, []);

  // ✅ Set up real-time subscription for usage logs with debounce
  useEffect(() => {
    console.log('Setting up real-time subscription for usage logs...');
    
    let updateTimeout;
    const pendingUpdates = new Map();
    
    const processUpdates = () => {
      if (pendingUpdates.size === 0) return;
      
      const updates = Array.from(pendingUpdates.values());
      pendingUpdates.clear();
      
      setUsageLogs(prev => {
        let result = [...prev];

        for (const { type, payload } of updates) {
          const newRec = payload.new ? normalizeRecord(payload.new) : null;
          const oldRec = payload.old ? normalizeRecord(payload.old) : null;

          if (type === 'INSERT') {
            if (!result.some(r => r.id === newRec.id)) {
              result = [newRec, ...result];
            }
          } else if (type === 'UPDATE') {
            const idx = result.findIndex(r => r.id === newRec.id);
            if (idx !== -1) {
              if (!deepEqual(result[idx], newRec)) {
                result[idx] = newRec;
              }
            } else {
              result = [newRec, ...result];
            }
          } else if (type === 'DELETE') {
            if (oldRec && result.some(r => r.id === oldRec.id)) {
              result = result.filter(log => log.id !== oldRec.id);
            }
          }
        }

        if (deepEqual(result, prev)) return prev;
        return result;
      });
    };
    
    const usageLogsSubscription = supabase
      .channel('usage-logs-realtime-context')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'usage_logs'
        },
        (payload) => {
          console.log('Usage logs change (context):', payload.eventType);
          
          // Queue update instead of applying immediately
          pendingUpdates.set(payload.new?.id || payload.old?.id, {
            type: payload.eventType,
            payload
          });
          
          // Debounce: batch updates within 100ms window
          clearTimeout(updateTimeout);
          updateTimeout = setTimeout(processUpdates, 100);
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          console.log('✅ Real-time active for usage logs (context)');
        }
      });

    return () => {
      clearTimeout(updateTimeout);
      usageLogsSubscription.unsubscribe();
    };
  }, []);

  // ✅ Set up real-time subscription for audit logs with debounce
  useEffect(() => {
    console.log('Setting up real-time subscription for audit logs...');
    
    let updateTimeout;
    const pendingUpdates = new Map();
    
    const processUpdates = () => {
      if (pendingUpdates.size === 0) return;
      
      const updates = Array.from(pendingUpdates.values());
      pendingUpdates.clear();
      
      setAuditLogs(prev => {
        let result = [...prev];

        for (const { type, payload } of updates) {
          const newRec = payload.new ? normalizeRecord(payload.new) : null;
          const oldRec = payload.old ? normalizeRecord(payload.old) : null;

          if (type === 'INSERT') {
            if (!result.some(r => r.id === newRec.id)) {
              result = [newRec, ...result];
            }
          } else if (type === 'UPDATE') {
            const idx = result.findIndex(r => r.id === newRec.id);
            if (idx !== -1) {
              if (!deepEqual(result[idx], newRec)) {
                result[idx] = newRec;
              }
            } else {
              result = [newRec, ...result];
            }
          } else if (type === 'DELETE') {
            if (oldRec && result.some(r => r.id === oldRec.id)) {
              result = result.filter(log => log.id !== oldRec.id);
            }
          }
        }

        if (deepEqual(result, prev)) return prev;
        return result;
      });
    };
    
    const auditLogsSubscription = supabase
      .channel('audit-logs-realtime-context')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'audit_logs'
        },
        (payload) => {
          console.log('Audit logs change (context):', payload.eventType);
          
          // Queue update instead of applying immediately
          pendingUpdates.set(payload.new?.id || payload.old?.id, {
            type: payload.eventType,
            payload
          });
          
          // Debounce: batch updates within 100ms window
          clearTimeout(updateTimeout);
          updateTimeout = setTimeout(processUpdates, 100);
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          console.log('✅ Real-time active for audit logs (context)');
        }
      });

    return () => {
      clearTimeout(updateTimeout);
      auditLogsSubscription.unsubscribe();
    };
  }, []);

  return (
    <DatabaseContext.Provider
      value={{
        chemicals,
        setChemicals,
        fetchChemicals,
        addChemical,
        equipment,
        setEquipment,
        fetchEquipment,
        usageLogs,
        setUsageLogs,
        addUsageLog,
        fetchUsageLogs,
        auditLogs,
        setAuditLogs,
        fetchAuditLogs,
        addAuditLog: addAuditLogEntry,
        loading,
        error
      }}
    >
      {children}
    </DatabaseContext.Provider>
  );
}