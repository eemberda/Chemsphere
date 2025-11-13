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

  // ✅ Set up real-time subscription for chemicals
  useEffect(() => {
    console.log('Setting up real-time subscription for chemicals...');
    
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
          
          if (payload.eventType === 'INSERT') {
            setChemicals(prev => [payload.new, ...prev]);
          } else if (payload.eventType === 'UPDATE') {
            setChemicals(prev =>
              prev.map(chem => chem.id === payload.new.id ? payload.new : chem)
            );
          } else if (payload.eventType === 'DELETE') {
            setChemicals(prev =>
              prev.filter(chem => chem.id !== payload.old.id)
            );
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          console.log('✅ Real-time active for chemicals (context)');
        }
      });

    return () => {
      chemicalsSubscription.unsubscribe();
    };
  }, []);

  // ✅ Set up real-time subscription for equipment
  useEffect(() => {
    console.log('Setting up real-time subscription for equipment...');
    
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
          
          if (payload.eventType === 'INSERT') {
            setEquipment(prev => [payload.new, ...prev]);
          } else if (payload.eventType === 'UPDATE') {
            setEquipment(prev =>
              prev.map(eq => eq.id === payload.new.id ? payload.new : eq)
            );
          } else if (payload.eventType === 'DELETE') {
            setEquipment(prev =>
              prev.filter(eq => eq.id !== payload.old.id)
            );
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          console.log('✅ Real-time active for equipment (context)');
        }
      });

    return () => {
      equipmentSubscription.unsubscribe();
    };
  }, []);

  // ✅ Set up real-time subscription for usage logs
  useEffect(() => {
    console.log('Setting up real-time subscription for usage logs...');
    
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
          
          if (payload.eventType === 'INSERT') {
            setUsageLogs(prev => [payload.new, ...prev]);
          } else if (payload.eventType === 'UPDATE') {
            setUsageLogs(prev =>
              prev.map(log => log.id === payload.new.id ? payload.new : log)
            );
          } else if (payload.eventType === 'DELETE') {
            setUsageLogs(prev =>
              prev.filter(log => log.id !== payload.old.id)
            );
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          console.log('✅ Real-time active for usage logs (context)');
        }
      });

    return () => {
      usageLogsSubscription.unsubscribe();
    };
  }, []);

  // ✅ Set up real-time subscription for audit logs
  useEffect(() => {
    console.log('Setting up real-time subscription for audit logs...');
    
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
          
          if (payload.eventType === 'INSERT') {
            setAuditLogs(prev => [payload.new, ...prev]);
          } else if (payload.eventType === 'UPDATE') {
            setAuditLogs(prev =>
              prev.map(log => log.id === payload.new.id ? payload.new : log)
            );
          } else if (payload.eventType === 'DELETE') {
            setAuditLogs(prev =>
              prev.filter(log => log.id !== payload.old.id)
            );
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          console.log('✅ Real-time active for audit logs (context)');
        }
      });

    return () => {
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