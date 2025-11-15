import { supabase } from '../lib/supabase/supabaseClient';

// Helper function to convert snake_case to camelCase for database
const toCamelCase = (obj) => {
  if (!obj) return obj;
  
  const result = {};
  for (const [key, value] of Object.entries(obj)) {
    const camelKey = key.replace(/_([a-z])/g, (g) => g[1].toUpperCase());
    result[camelKey] = value;
  }
  return result;
};

// Helper function to convert camelCase to snake_case for frontend
const toSnakeCase = (obj) => {
  if (!obj) return obj;
  
  const result = {};
  for (const [key, value] of Object.entries(obj)) {
    const snakeKey = key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
    result[snakeKey] = value;
  }
  return result;
};

export const getAllEquipment = async () => {
  try {
    const { data, error } = await supabase
      .from('equipment')
      .select('*')
      .order('name');

    if (error) throw error;
    
    // Database returns snake_case, keep as-is
    return data;
  } catch (error) {
    console.error('Error fetching equipment:', error);
    throw error;
  }
};

export const getEquipmentById = async (id) => {
  try {
    const { data, error } = await supabase
      .from('equipment')
      .select('*')
      .eq('id', id)
      .single();

    if (error) throw error;
    
    // Database returns snake_case, keep as-is
    return data;
  } catch (error) {
    console.error('Error fetching equipment:', error);
    throw error;
  }
};

export const createEquipment = async (equipmentData) => {
  try {
    // Database uses snake_case, keep data as-is
    console.log('🔄 [createEquipment] Creating equipment with data:', equipmentData);
    
    const { data, error } = await supabase
      .from('equipment')
      .insert([equipmentData])
      .select()
      .single();

    console.log('📋 [createEquipment] Supabase response:', { data, error });

    if (error) {
      console.error('❌ [createEquipment] Supabase insert error:', error);
      throw new Error(error.message || error.details || 'Insert failed');
    }

    if (!data) {
      throw new Error('No data returned from insert');
    }

    // Add audit log with correct schema
    try {
      const { data: { user } } = await supabase.auth.getUser();
      const { data: userProfile } = await supabase
        .from('users')
        .select('username, role')
        .eq('id', user?.id)
        .single();

      await supabase.from('audit_logs').insert([{
        user_id: user?.id || null,
        action: 'INSERT',
        target: 'equipment',
        metadata: {
          equipment_id: data.id,
          item_name: data.name,
          user_name: userProfile?.username || 'System',
          user_role: userProfile?.role || 'user',
          quick_details: `Model: ${data.model || 'N/A'} • Serial: ${data.serial_id} • Status: ${data.status} • Location: ${data.location}`,
          model: data.model,
          serial_id: data.serial_id,
          status: data.status,
          location: data.location,
          purchase_date: data.purchase_date,
          warranty_expiration: data.warranty_expiration,
          timestamp: new Date().toISOString()
        },
        created_at: new Date().toISOString()
      }]);
      console.log('📝 [createEquipment] Audit log created');
    } catch (auditError) {
      console.warn('⚠️ [createEquipment] Audit log failed:', auditError?.message || auditError);
      // Don't fail the operation if audit logging fails
    }

    console.log('✅ [createEquipment] Insert successful, returning:', data);
    return { success: true, data };
  } catch (error) {
    console.error('❌ [createEquipment] Error:', error);
    throw error;
  }
};

export const updateEquipment = async (id, equipmentData) => {
  try {
    console.log('🔄 [updateEquipment] Starting update for ID:', id);
    console.log('📋 [updateEquipment] Update data:', equipmentData);

    // STEP 1: Get current user for audit
    const { data: { user } } = await supabase.auth.getUser();
    const { data: userProfile } = await supabase
      .from('users')
      .select('username, role')
      .eq('id', user?.id)
      .single();

    // STEP 2: Update the equipment
    const { data, error } = await supabase
      .from('equipment')
      .update(equipmentData)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      console.error('❌ [updateEquipment] Update failed:', error);
      throw error;
    }

    if (!data) {
      throw new Error('No data returned from update');
    }

    console.log('✅ [updateEquipment] Equipment updated successfully');

    // STEP 3: Log audit (non-blocking)
    try {
      await supabase.from('audit_logs').insert([{
        user_id: user?.id || null,
        action: 'UPDATE',
        target: 'equipment',
        metadata: {
          equipment_id: data.id,
          item_name: data.name,
          user_name: userProfile?.username || 'System',
          user_role: userProfile?.role || 'user',
          quick_details: `Model: ${data.model || 'N/A'} • Serial: ${data.serial_id} • Status: ${data.status} • Location: ${data.location}`,
          model: data.model,
          serial_id: data.serial_id,
          status: data.status,
          location: data.location,
          changes: equipmentData,
          timestamp: new Date().toISOString()
        },
        created_at: new Date().toISOString()
      }]);
      console.log('📝 [updateEquipment] Audit log created');
    } catch (auditError) {
      console.warn('⚠️ [updateEquipment] Audit log failed:', auditError?.message || auditError);
      // Don't fail the operation if audit logging fails
    }
    
    return { success: true, data };
  } catch (error) {
    console.error('❌ [updateEquipment] Error:', error);
    throw error;
  }
};

export const deleteEquipment = async (id) => {
  try {
    console.log('🗑️ [deleteEquipment] Starting deletion for ID:', id);
    
    // STEP 1: Get equipment details before deletion for audit
    const { data: equipmentData, error: fetchError } = await supabase
      .from('equipment')
      .select('*')
      .eq('id', id)
      .single();

    if (fetchError) {
      console.error('❌ [deleteEquipment] Failed to fetch equipment:', fetchError);
      throw fetchError;
    }

    if (!equipmentData) {
      throw new Error('Equipment not found');
    }

    console.log('📋 [deleteEquipment] Equipment to delete:', equipmentData);

    // STEP 2: Get current user for audit
    const { data: { user } } = await supabase.auth.getUser();
    const { data: userProfile } = await supabase
      .from('users')
      .select('username, role')
      .eq('id', user?.id)
      .single();

    // STEP 3: Delete the equipment
    console.log('🗑️ [deleteEquipment] Attempting to delete equipment...');
    const { error: deleteError } = await supabase
      .from('equipment')
      .delete()
      .eq('id', id);

    if (deleteError) {
      console.error('❌ [deleteEquipment] Deletion failed:', deleteError);
      console.error('❌ [deleteEquipment] Error details:', JSON.stringify(deleteError, null, 2));
      return { success: false, error: deleteError.message || 'Delete operation blocked by database policies' };
    }

    console.log('✅ [deleteEquipment] Equipment deleted successfully');

    // STEP 4: Log audit (non-blocking)
    try {
      await supabase.from('audit_logs').insert([{
        user_id: user?.id || null,
        action: 'DELETE',
        target: 'equipment',
        metadata: {
          equipment_id: equipmentData.id,
          item_name: equipmentData.name,
          user_name: userProfile?.username || 'System',
          user_role: userProfile?.role || 'user',
          quick_details: `Model: ${equipmentData.model || 'N/A'} • Serial: ${equipmentData.serial_id} • Status: ${equipmentData.status} • Location: ${equipmentData.location}`,
          model: equipmentData.model,
          serial_id: equipmentData.serial_id,
          status: equipmentData.status,
          location: equipmentData.location,
          timestamp: new Date().toISOString()
        },
        created_at: new Date().toISOString()
      }]);
      console.log('📝 [deleteEquipment] Audit log created');
    } catch (auditError) {
      console.warn('⚠️ [deleteEquipment] Audit log failed:', auditError?.message || auditError);
      // Don't fail the operation if audit logging fails
    }

    return { success: true, deletedEquipment: equipmentData };
  } catch (error) {
    console.error('❌ [deleteEquipment] Error:', error);
    console.error('❌ [deleteEquipment] Full error object:', JSON.stringify(error, null, 2));
    
    // Return structured error instead of throwing
    return { 
      success: false, 
      error: error.message || error.hint || 'Delete operation failed. Check database triggers and policies.' 
    };
  }
};

export const getMaintenanceRequiredEquipment = async () => {
  try {
    const { data, error } = await supabase
      .from('equipment')
      .select('*')
      .eq('maintenanceRequired', true)
      .order('lastMaintenanceDate');

    if (error) throw error;
    
    // Convert camelCase to snake_case for frontend
    return data.map(item => toSnakeCase(item));
  } catch (error) {
    console.error('Error fetching maintenance required equipment:', error);
    throw error;
  }
};

export const updateMaintenanceStatus = async (id, maintenanceData) => {
  try {
    // Convert snake_case to camelCase for database
    const dbData = toCamelCase(maintenanceData);
    
    const { data, error } = await supabase
      .from('equipment')
      .update({
        lastMaintenanceDate: new Date().toISOString(),
        maintenanceRequired: false,
        ...dbData
      })
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;
    
    // Convert camelCase to snake_case for frontend
    return toSnakeCase(data);
  } catch (error) {
    console.error('Error updating maintenance status:', error);
    throw error;
  }
};