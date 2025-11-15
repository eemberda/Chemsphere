import { supabase } from '../lib/supabase/supabaseClient';

// Helper function to convert snake_case to camelCase for frontend
const toCamelCase = (obj) => {
  if (!obj) return obj;
  
  const result = {};
  for (const [key, value] of Object.entries(obj)) {
    const camelKey = key.replace(/_([a-z])/g, (g) => g[1].toUpperCase());
    result[camelKey] = value;
  }
  return result;
};

// Helper function to convert camelCase to snake_case for database
const toSnakeCase = (obj) => {
  if (!obj) return obj;
  
  const result = {};
  for (const [key, value] of Object.entries(obj)) {
    const snakeKey = key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
    result[snakeKey] = value;
  }
  return result;
};

export const getAllChemicals = async () => {
  try {
    const { data, error } = await supabase
      .from('chemicals')
      .select('*')
      .order('name');

    if (error) throw error;
    
    // Convert snake_case to camelCase for frontend
    return data.map(item => toCamelCase(item));
  } catch (error) {
    console.error('Error fetching chemicals:', error);
    throw error;
  }
};

export const getChemicalById = async (id) => {
  try {
    const { data, error } = await supabase
      .from('chemicals')
      .select('*')
      .eq('id', id)
      .single();

    if (error) throw error;
    
    // Convert snake_case to camelCase for frontend
    return toCamelCase(data);
  } catch (error) {
    console.error('Error fetching chemical:', error);
    throw error;
  }
};

export const createChemical = async (chemicalData) => {
  try {
    console.log('🔄 [createChemical] Creating chemical with data:', chemicalData);

    // STEP 1: Get current user for audit
    const { data: { user } } = await supabase.auth.getUser();
    const { data: userProfile } = await supabase
      .from('users')
      .select('username, role')
      .eq('id', user?.id)
      .single();

    // STEP 2: Convert camelCase to snake_case for database
    const dbData = toSnakeCase(chemicalData);
    
    // STEP 3: Insert the chemical
    const { data, error } = await supabase
      .from('chemicals')
      .insert([dbData])
      .select()
      .single();

    if (error) {
      console.error('❌ [createChemical] Insert failed:', error);
      throw error;
    }

    if (!data) {
      throw new Error('No data returned from insert');
    }

    console.log('✅ [createChemical] Chemical created successfully');

    // STEP 4: Log audit (non-blocking)
    try {
      await supabase.from('audit_logs').insert([{
        user_id: user?.id || null,
        action: 'INSERT',
        target: 'chemical',
        metadata: {
          chemical_id: data.id,
          item_name: data.name,
          user_name: userProfile?.username || 'System',
          user_role: userProfile?.role || 'user',
          quick_details: `Batch: ${data.batch_number} • Brand: ${data.brandname} • Quantity: ${data.initial_quantity}`,
          batch_number: data.batch_number,
          brandname: data.brandname,
          initial_quantity: data.initial_quantity,
          current_quantity: data.current_quantity,
          expiration_date: data.expiration_date,
          timestamp: new Date().toISOString()
        },
        created_at: new Date().toISOString()
      }]);
      console.log('📝 [createChemical] Audit log created');
    } catch (auditError) {
      console.warn('⚠️ [createChemical] Audit log failed:', auditError?.message || auditError);
      // Don't fail the operation if audit logging fails
    }
    
    // Convert snake_case to camelCase for frontend
    return { success: true, data: toCamelCase(data) };
  } catch (error) {
    console.error('❌ [createChemical] Error:', error);
    throw error;
  }
};

export const updateChemical = async (id, chemicalData) => {
  try {
    console.log('🔄 [updateChemical] Starting update for ID:', id);
    console.log('📋 [updateChemical] Update data:', chemicalData);

    // STEP 1: Get current user for audit
    const { data: { user } } = await supabase.auth.getUser();
    const { data: userProfile } = await supabase
      .from('users')
      .select('username, role')
      .eq('id', user?.id)
      .single();

    // STEP 2: Convert camelCase to snake_case for database
    const dbData = toSnakeCase(chemicalData);
    
    // STEP 3: Update the chemical
    const { data, error } = await supabase
      .from('chemicals')
      .update(dbData)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      console.error('❌ [updateChemical] Update failed:', error);
      throw error;
    }

    if (!data) {
      throw new Error('No data returned from update');
    }

    console.log('✅ [updateChemical] Chemical updated successfully');

    // STEP 4: Log audit (non-blocking)
    try {
      await supabase.from('audit_logs').insert([{
        user_id: user?.id || null,
        action: 'UPDATE',
        target: 'chemical',
        metadata: {
          chemical_id: data.id,
          item_name: data.name,
          user_name: userProfile?.username || 'System',
          user_role: userProfile?.role || 'user',
          quick_details: `Batch: ${data.batch_number} • Brand: ${data.brandname} • Quantity: ${data.current_quantity}`,
          batch_number: data.batch_number,
          brandname: data.brandname,
          current_quantity: data.current_quantity,
          changes: chemicalData,
          timestamp: new Date().toISOString()
        },
        created_at: new Date().toISOString()
      }]);
      console.log('📝 [updateChemical] Audit log created');
    } catch (auditError) {
      console.warn('⚠️ [updateChemical] Audit log failed:', auditError?.message || auditError);
      // Don't fail the operation if audit logging fails
    }
    
    // Convert snake_case to camelCase for frontend
    return { success: true, data: toCamelCase(data) };
  } catch (error) {
    console.error('❌ [updateChemical] Error:', error);
    throw error;
  }
};

export const deleteChemical = async (id) => {
  try {
    console.log('🗑️ [deleteChemical] Starting deletion for ID:', id);
    
    // STEP 1: Get chemical details before deletion for audit
    const { data: chemicalData, error: fetchError } = await supabase
      .from('chemicals')
      .select('*')
      .eq('id', id)
      .single();

    if (fetchError) {
      console.error('❌ [deleteChemical] Failed to fetch chemical:', fetchError);
      throw fetchError;
    }

    if (!chemicalData) {
      throw new Error('Chemical not found');
    }

    console.log('📋 [deleteChemical] Chemical to delete:', chemicalData);

    // STEP 2: Get current user for audit
    const { data: { user } } = await supabase.auth.getUser();
    const { data: userProfile } = await supabase
      .from('users')
      .select('username, role')
      .eq('id', user?.id)
      .single();

    // STEP 3: Delete the chemical
    console.log('🗑️ [deleteChemical] Attempting to delete chemical...');
    const { error: deleteError } = await supabase
      .from('chemicals')
      .delete()
      .eq('id', id);

    if (deleteError) {
      console.error('❌ [deleteChemical] Deletion failed:', deleteError);
      console.error('❌ [deleteChemical] Error details:', JSON.stringify(deleteError, null, 2));
      return { success: false, error: deleteError.message || 'Delete operation blocked by database policies' };
    }

    console.log('✅ [deleteChemical] Chemical deleted successfully');

    // STEP 4: Log audit (non-blocking)
    try {
      await supabase.from('audit_logs').insert([{
        user_id: user?.id || null,
        action: 'DELETE',
        target: 'chemical',
        metadata: {
          chemical_id: chemicalData.id,
          item_name: chemicalData.name,
          user_name: userProfile?.username || 'System',
          user_role: userProfile?.role || 'user',
          quick_details: `Batch: ${chemicalData.batch_number} • Brand: ${chemicalData.brandname} • Quantity: ${chemicalData.current_quantity}`,
          batch_number: chemicalData.batch_number,
          brandname: chemicalData.brandname,
          current_quantity: chemicalData.current_quantity,
          timestamp: new Date().toISOString()
        },
        created_at: new Date().toISOString()
      }]);
      console.log('📝 [deleteChemical] Audit log created');
    } catch (auditError) {
      console.warn('⚠️ [deleteChemical] Audit log failed:', auditError?.message || auditError);
      // Don't fail the operation if audit logging fails
    }

    return { success: true, deletedChemical: toCamelCase(chemicalData) };
  } catch (error) {
    console.error('❌ [deleteChemical] Error:', error);
    throw error;
  }
};

export const getExpiredChemicals = async () => {
  try {
    const { data, error } = await supabase
      .from('chemicals')
      .select('*')
      .lt('expiration_date', new Date().toISOString())
      .order('expiration_date');

    if (error) throw error;
    
    // Convert snake_case to camelCase for frontend
    return data.map(item => toCamelCase(item));
  } catch (error) {
    console.error('Error fetching expired chemicals:', error);
    throw error;
  }
};

export const getLowStockChemicals = async (threshold = 10) => {
  try {
    const { data, error } = await supabase
      .from('chemicals')
      .select('*')
      .lte('current_quantity', threshold)
      .order('current_quantity');

    if (error) throw error;
    
    // Convert snake_case to camelCase for frontend
    return data.map(item => toCamelCase(item));
  } catch (error) {
    console.error('Error fetching low stock chemicals:', error);
    throw error;
  }
};

// New function to get opened chemicals
export const getOpenedChemicals = async () => {
  try {
    const { data, error } = await supabase
      .from('chemicals')
      .select('*')
      .eq('opened', true)
      .gt('remaining_amount', 0)
      .order('name');

    if (error) throw error;
    
    // Convert snake_case to camelCase for frontend
    return data.map(item => toCamelCase(item));
  } catch (error) {
    console.error('Error fetching opened chemicals:', error);
    throw error;
  }
};

// New function to update chemical quantity after usage
export const updateChemicalQuantity = async (id, quantityUsed) => {
  try {
    // First get the current chemical
    const { data: chemical, error: fetchError } = await supabase
      .from('chemicals')
      .select('current_quantity')
      .eq('id', id)
      .single();

    if (fetchError) throw fetchError;

    const newQuantity = Math.max(0, chemical.current_quantity - quantityUsed);
    
    const { data, error } = await supabase
      .from('chemicals')
      .update({ 
        current_quantity: newQuantity,
        updated_at: new Date().toISOString()
      })
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;
    
    return toCamelCase(data);
  } catch (error) {
    console.error('Error updating chemical quantity:', error);
    throw error;
  }
};