import { supabase } from '../lib/supabase/supabaseClient'

// Helper to normalize chemical data from DB (brandname → brand, volume_per_unit → unit with measure)
const normalizeChemical = (chem) => {
  if (!chem) return chem;
  const measure = chem.unit_measure || 'mL';
  return {
    ...chem,
    brand: chem.brandname || chem.brand,
    unit: chem.volume_per_unit != null ? `${chem.volume_per_unit}${measure}` : chem.unit,
    // Keep original fields too for compatibility
    brandname: chem.brandname,
    volume_per_unit: chem.volume_per_unit,
    unit_measure: chem.unit_measure || measure
  };
};

export async function getChemicals() {
  try {
    const { data, error } = await supabase.from('chemicals').select('*')
    if (error) throw error
    // Normalize all chemicals
    const normalized = data ? data.map(normalizeChemical) : [];
    return { data: normalized, error: null }
  } catch (error) {
    return { data: null, error }
  }
}

export async function addChemical(chemical) {
  try {
    const { data, error } = await supabase.from('chemicals').insert([chemical]).select()
    if (error) throw error
    return { data, error: null }
  } catch (error) {
    return { data: null, error }
  }
}

export async function getEquipment() {
  try {
    const { data, error } = await supabase.from('equipment').select('*')
    if (error) throw error
    return { data, error: null }
  } catch (error) {
    return { data: null, error }
  }
}

export async function addUsageLog(log) {
  try {
    const { data, error } = await supabase.from('usage_logs').insert([log]).select()
    if (error) throw error
    return { data, error: null }
  } catch (error) {
    return { data: null, error }
  }
}

export async function getUsageLogs() {
  try {
    const { data, error } = await supabase.from('usage_logs').select('*')
    if (error) throw error
    return { data, error: null }
  } catch (error) {
    return { data: null, error }
  }
}

export const getAuditLogs = async () => {
  return await supabase
    .from('audit_logs')
    .select('*')
    .order('created_at', { ascending: false });
};

export const addAuditLog = async (logData) => {
  return await supabase
    .from('audit_logs')
    .insert([{
      type: logData.type,
      action: logData.action,
      item_name: logData.item_name || logData.itemName,
      user_role: logData.user_role || logData.userRole,
      user_name: logData.user_name || logData.userName,
      details: logData.details
    }])
    .select();
};