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

// Helper to normalize chemical data from DB (brandname → brand, volume_per_unit → unit with measure)
const normalizeChemical = (chem) => {
  if (!chem) return chem;
  const measure = chem.unit_measure || chem.unitMeasure || 'mL';
  const volPerUnit = chem.volume_per_unit ?? chem.volumePerUnit;
  
  return {
    // snake_case (for DB compatibility)
    id: chem.id,
    name: chem.name,
    batch_number: chem.batch_number || chem.batchNumber,
    brandname: chem.brandname || chem.brand || 'N/A',
    physical_state: chem.physical_state || chem.physicalState || 'liquid',
    volume_per_unit: volPerUnit,
    unit_measure: measure,
    initial_quantity: chem.initial_quantity ?? chem.initialQuantity ?? 0,
    current_quantity: chem.current_quantity ?? chem.currentQuantity ?? 0,
    low_stock_threshold: chem.low_stock_threshold ?? chem.lowStockThreshold ?? 5,
    expiration_date: chem.expiration_date || chem.expirationDate,
    date_of_arrival: chem.date_of_arrival || chem.dateOfArrival,
    safety_class: chem.safety_class || chem.safetyClass,
    location: chem.location || 'Unknown',
    ghs_symbols: chem.ghs_symbols || chem.ghsSymbols || [],
    opened: chem.opened || false,
    remaining_amount: chem.remaining_amount ?? chem.remainingAmount,
    parent_chemical_id: chem.parent_chemical_id || chem.parentChemicalId,
    created_at: chem.created_at || chem.createdAt,
    updated_at: chem.updated_at || chem.updatedAt,
    
    // camelCase (for frontend compatibility)
    batchNumber: chem.batch_number || chem.batchNumber,
    brand: chem.brandname || chem.brand || 'N/A',
    physicalState: chem.physical_state || chem.physicalState || 'liquid',
    volumePerUnit: volPerUnit,
    unitMeasure: measure,
    unit: volPerUnit != null ? `${volPerUnit}${measure}` : chem.unit,
    initialQuantity: chem.initial_quantity ?? chem.initialQuantity ?? 0,
    currentQuantity: chem.current_quantity ?? chem.currentQuantity ?? 0,
    lowStockThreshold: chem.low_stock_threshold ?? chem.lowStockThreshold ?? 5,
    expirationDate: chem.expiration_date || chem.expirationDate,
    dateOfArrival: chem.date_of_arrival || chem.dateOfArrival,
    safetyClass: chem.safety_class || chem.safetyClass,
    ghsSymbols: chem.ghs_symbols || chem.ghsSymbols || [],
    remainingAmount: chem.remaining_amount ?? chem.remainingAmount,
    parentChemicalId: chem.parent_chemical_id || chem.parentChemicalId,
    createdAt: chem.created_at || chem.createdAt,
    updatedAt: chem.updated_at || chem.updatedAt
  };
};

// Note: Keep records in snake_case to match existing components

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
          const newRec = payload.new || null;
          const oldRec = payload.old || null;

          if (type === 'INSERT') {
            console.log('➕ INSERT chemical:', newRec?.id, newRec?.name);
            const normalized = normalizeChemical(newRec);
            if (!result.some(r => r.id === normalized.id)) {
              result = [normalized, ...result];
              console.log('✅ Chemical added to state');
            } else {
              console.log('⚠️ Chemical already exists in state, skipping');
            }
          } else if (type === 'UPDATE') {
            console.log('📝 UPDATE chemical:', newRec?.id, newRec?.name);
            const normalized = normalizeChemical(newRec);
            const idx = result.findIndex(r => r.id === normalized.id);
            if (idx !== -1) {
              if (!deepEqual(result[idx], normalized)) {
                result[idx] = normalized;
                console.log('✅ Chemical updated in state');
              }
            } else {
              result = [normalized, ...result];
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
          const newRec = payload.new || null;
          const oldRec = payload.old || null;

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
          const newRec = payload.new || null;
          const oldRec = payload.old || null;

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
          const newRec = payload.new || null;
          const oldRec = payload.old || null;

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