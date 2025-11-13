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
      setLoading(true);
      setError(null);
      const result = await getChemicals();
      const data = result.data || [];
      setChemicals(data);
      return data;
    } catch (err) {
      console.error('Error fetching chemicals:', err);
      setError('Failed to fetch chemicals.');
      return [];
    } finally {
      setLoading(false);
    }
  };

  // ✅ Fetch equipment (one-time)
  const fetchEquipment = async () => {
    try {
      setLoading(true);
      const result = await getEquipment();
      const data = result.data || [];
      setEquipment(data);
      return data;
    } catch (err) {
      console.error('Error fetching equipment:', err);
      setError('Failed to fetch equipment.');
      return [];
    } finally {
      setLoading(false);
    }
  };

  // ✅ Fetch usage logs (one-time)
  const fetchUsageLogs = async () => {
    try {
      const result = await getUsageLogs();
      const data = result.data || [];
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
      const data = result.data || [];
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
      
      setChemicals(prev => {
        let result = [...prev];
        
        for (const { type, payload } of updates) {
          if (type === 'INSERT') {
            result = [payload.new, ...result];
          } else if (type === 'UPDATE') {
            result = result.map(chem => chem.id === payload.new.id ? payload.new : chem);
          } else if (type === 'DELETE') {
            result = result.filter(chem => chem.id !== payload.old.id);
          }
        }
        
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
          console.log('Chemicals change (context):', payload.eventType);
          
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
      
      setEquipment(prev => {
        let result = [...prev];
        
        for (const { type, payload } of updates) {
          if (type === 'INSERT') {
            result = [payload.new, ...result];
          } else if (type === 'UPDATE') {
            result = result.map(eq => eq.id === payload.new.id ? payload.new : eq);
          } else if (type === 'DELETE') {
            result = result.filter(eq => eq.id !== payload.old.id);
          }
        }
        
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
          console.log('Equipment change (context):', payload.eventType);
          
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
          if (type === 'INSERT') {
            result = [payload.new, ...result];
          } else if (type === 'UPDATE') {
            result = result.map(log => log.id === payload.new.id ? payload.new : log);
          } else if (type === 'DELETE') {
            result = result.filter(log => log.id !== payload.old.id);
          }
        }
        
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
          if (type === 'INSERT') {
            result = [payload.new, ...result];
          } else if (type === 'UPDATE') {
            result = result.map(log => log.id === payload.new.id ? payload.new : log);
          } else if (type === 'DELETE') {
            result = result.filter(log => log.id !== payload.old.id);
          }
        }
        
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