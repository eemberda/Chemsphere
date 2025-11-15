import { supabase } from '../lib/supabase/supabaseClient';

export const logChemicalUsage = async (usageData) => {
  try {
    const { equipment_ids = [], chemical_usages = [], ...logData } = usageData;
    
    // Validate chemical quantities if we're using chemicals
    if (chemical_usages && chemical_usages.length > 0) {
      for (const usage of chemical_usages) {
        const { data: chemical, error: chemError } = await supabase
          .from('chemicals')
          .select('current_quantity')
          .eq('id', usage.chemical_id)
          .single();

        if (chemError) throw chemError;

        if (chemical.current_quantity < usage.quantity) {
          throw new Error(`Insufficient quantity for chemical ${usage.chemical_id}. Available: ${chemical.current_quantity}`);
        }
      }
    }

    // Insert the main usage log
    const { data: usageLog, error } = await supabase
      .from('usage_logs')
      .insert([{
        user_id: logData.user_id,
        user_name: logData.user_name,
        date: logData.date,
        notes: logData.notes,
        location: logData.location,
        created_at: new Date().toISOString()
      }])
      .select()
      .single();

    if (error) throw error;

    // Link equipment through junction table
    if (equipment_ids && equipment_ids.length > 0) {
      const equipmentLinks = equipment_ids.map(equipment_id => ({
        usage_log_id: usageLog.id,
        equipment_id: equipment_id
      }));

      const { error: equipmentError } = await supabase
        .from('usage_log_equipment')
        .insert(equipmentLinks);

      if (equipmentError) throw equipmentError;
    }

    // Handle chemical usages through chemical_usage table
    if (chemical_usages && chemical_usages.length > 0) {
      const chemicalUsageEntries = chemical_usages.map(usage => ({
        usage_log_id: usageLog.id,
        chemical_id: usage.chemical_id,
        quantity: usage.quantity,
        unit: usage.unit,
        opened: usage.opened || false,
        remaining_amount: usage.remaining_amount,
        remaining_unit: usage.remaining_unit || null
      }));

      const { error: chemicalUsageError } = await supabase
        .from('chemical_usage')
        .insert(chemicalUsageEntries);

      if (chemicalUsageError) throw chemicalUsageError;

      // Update chemical quantities for each chemical used
      for (const usage of chemical_usages) {
        const { data: chemical } = await supabase
          .from('chemicals')
          .select('current_quantity')
          .eq('id', usage.chemical_id)
          .single();

        const { error: updateError } = await supabase
          .from('chemicals')
          .update({ 
            current_quantity: chemical.current_quantity - usage.quantity
          })
          .eq('id', usage.chemical_id);

        if (updateError) throw updateError;
      }
    }

    // Audit logging for each chemical usage update
    try {
      const { data: { user } } = await supabase.auth.getUser();
      for (const usage of chemical_usages) {
        const { data: chemRow } = await supabase
          .from('chemicals')
          .select('current_quantity, low_stock_threshold')
          .eq('id', usage.chemical_id)
          .single();
        await supabase.from('audit_logs').insert([{
          user_id: user?.id || null,
          action: 'UPDATE',
          target: 'chemical_usage',
          metadata: {
            chemical_id: usage.chemical_id,
            used_quantity: usage.quantity,
            new_quantity: chemRow?.current_quantity,
            low_stock: chemRow?.low_stock_threshold != null && chemRow?.low_stock_threshold > 0 && chemRow?.current_quantity <= chemRow?.low_stock_threshold
          }
        }]);
      }
    } catch (auditErr) {
      console.warn('Audit log (usage) failed:', auditErr.message);
    }

    console.log('✅ Usage log created with equipment and chemicals');
    return usageLog;
  } catch (error) {
    console.error('Error logging usage:', error);
    throw error;
  }
};

export const getChemicalUsageLogs = async (userId = null) => {
  try {
    // First get the main usage logs
    let query = supabase
      .from('usage_logs')
      .select('*')
      .order('date', { ascending: false });

    if (userId) {
      query = query.eq('user_id', userId);
    }

    const { data: logs, error } = await query;
    if (error) throw error;

    // Manual joins for chemicals and equipment
    const logsWithDetails = await Promise.all(
      logs.map(async (log) => {
        // Get chemical usage details
        const { data: chemicalUsages } = await supabase
          .from('chemical_usage')
          .select('*')
          .eq('usage_log_id', log.id);

        // Get chemical details for each usage
        const chemicalsWithDetails = await Promise.all(
          (chemicalUsages || []).map(async (usage) => {
            const { data: chemical } = await supabase
              .from('chemicals')
              .select('id, name, batch_number, brandname, location, unit_measure, current_quantity')
              .eq('id', usage.chemical_id)
              .single();

            const normalizedChemical = chemical
              ? {
                  ...chemical,
                  brand: chemical.brandname,
                  unit: chemical.unit_measure,
                }
              : null;

            return {
              ...usage,
              chemical: normalizedChemical
            };
          })
        );

        // Get equipment details
        const { data: equipmentLinks } = await supabase
          .from('usage_log_equipment')
          .select('equipment_id')
          .eq('usage_log_id', log.id);

        const equipmentWithDetails = await Promise.all(
          (equipmentLinks || []).map(async (link) => {
            const { data: equipment } = await supabase
              .from('equipment')
              .select('id, name, model, serial_id, status, location')
              .eq('id', link.equipment_id)
              .single();

            return equipment;
          })
        );

        // Filter out any null equipment (in case equipment was deleted)
        const validEquipment = equipmentWithDetails.filter(eq => eq !== null);

        return {
          ...log,
          chemicals: chemicalsWithDetails.map(usage => ({
            id: usage.chemical_id,
            chemical_id: usage.chemical_id,
            chemical_name: usage.chemical?.name,
            quantity: usage.quantity,
            unit: usage.unit,
            opened: usage.opened,
            remaining_amount: usage.remaining_amount,
            remaining_unit: usage.remaining_unit,
            // Include chemical details for display
            name: usage.chemical?.name,
            batch_number: usage.chemical?.batch_number,
            brand: usage.chemical?.brand,
            location: usage.chemical?.location,
            current_quantity: usage.chemical?.current_quantity
          })),
          equipment: validEquipment
        };
      })
    );

    return logsWithDetails;
  } catch (error) {
    console.error('Error fetching chemical usage logs:', error);
    throw error;
  }
};

// Update other functions to use manual joins
export const getChemicalUsageHistory = async (chemicalId = null, startDate = null, endDate = null) => {
  try {
    let query = supabase
      .from('chemical_usage')
      .select('*')
      .order('created_at', { ascending: false });

    if (chemicalId) {
      query = query.eq('chemical_id', chemicalId);
    }

    const { data: chemicalUsages, error } = await query;
    if (error) throw error;

    // Get usage log details for each chemical usage
    const usageWithDetails = await Promise.all(
      (chemicalUsages || []).map(async (usage) => {
        const { data: usageLog } = await supabase
          .from('usage_logs')
          .select('*')
          .eq('id', usage.usage_log_id)
          .single();

        const { data: chemical } = await supabase
          .from('chemicals')
          .select('name, batch_number, brandname')
          .eq('id', usage.chemical_id)
          .single();

        return {
          ...usage,
          usage_log: usageLog,
          chemical: chemical ? { ...chemical, brand: chemical.brandname } : chemical
        };
      })
    );

    // Apply date filters
    let filteredData = usageWithDetails;
    if (startDate) {
      filteredData = filteredData.filter(item => 
        item.usage_log && new Date(item.usage_log.date) >= new Date(startDate)
      );
    }
    if (endDate) {
      filteredData = filteredData.filter(item => 
        item.usage_log && new Date(item.usage_log.date) <= new Date(endDate)
      );
    }

    return filteredData;
  } catch (error) {
    console.error('Error fetching chemical usage history:', error);
    throw error;
  }
};

// Keep other functions as they are, but they might need similar manual join updates
export const getChemicalUsageByUser = async (userId) => {
  try {
    const { data, error } = await supabase
      .from('usage_logs')
      .select('*')
      .eq('user_id', userId)
      .order('date', { ascending: false });

    if (error) throw error;
    return data;
  } catch (error) {
    console.error('Error fetching chemical usage by user:', error);
    throw error;
  }
};

export const getChemicalUsageStats = async (chemicalId, timeframe = 'month') => {
  try {
    const now = new Date();
    let startDate;

    switch (timeframe) {
      case 'week':
        startDate = new Date(now.setDate(now.getDate() - 7));
        break;
      case 'month':
        startDate = new Date(now.setMonth(now.getMonth() - 1));
        break;
      case 'year':
        startDate = new Date(now.setFullYear(now.getFullYear() - 1));
        break;
      default:
        startDate = new Date(now.setMonth(now.getMonth() - 1));
    }

    const { data: chemicalUsages, error } = await supabase
      .from('chemical_usage')
      .select('quantity, created_at, usage_log_id')
      .eq('chemical_id', chemicalId)
      .gte('created_at', startDate.toISOString());

    if (error) throw error;

    // Get dates from usage logs
    const statsWithDates = await Promise.all(
      (chemicalUsages || []).map(async (usage) => {
        const { data: usageLog } = await supabase
          .from('usage_logs')
          .select('date')
          .eq('id', usage.usage_log_id)
          .single();

        return {
          quantity: usage.quantity,
          date: usageLog?.date || usage.created_at
        };
      })
    );

    return statsWithDates.sort((a, b) => new Date(a.date) - new Date(b.date));
  } catch (error) {
    console.error('Error fetching chemical usage stats:', error);
    throw error;
  }
};

export const updateChemicalUsageLog = async (logId, updateData) => {
  try {
    console.log('🔄 [updateChemicalUsageLog] Starting update for ID:', logId);
    console.log('📋 [updateChemicalUsageLog] Update data:', updateData);

    // STEP 1: Get current user for audit
    const { data: { user } } = await supabase.auth.getUser();
    const { data: userProfile } = await supabase
      .from('users')
      .select('username, role')
      .eq('id', user?.id)
      .single();

    // STEP 2: Update the usage log
    const { data, error } = await supabase
      .from('usage_logs')
      .update({
        ...updateData,
        updated_at: new Date().toISOString()
      })
      .eq('id', logId)
      .select()
      .single();

    if (error) {
      console.error('❌ [updateChemicalUsageLog] Update failed:', error);
      throw error;
    }

    if (!data) {
      throw new Error('No data returned from update');
    }

    console.log('✅ [updateChemicalUsageLog] Usage log updated successfully');

    // STEP 3: Log audit (non-blocking)
    try {
      await supabase.from('audit_logs').insert([{
        user_id: user?.id || null,
        action: 'UPDATE',
        target: 'usage_log',
        metadata: {
          usage_log_id: data.id,
          user_name: userProfile?.username || 'System',
          user_role: userProfile?.role || 'user',
          quick_details: `Date: ${data.date} • Location: ${data.location || 'N/A'}`,
          changes: updateData,
          timestamp: new Date().toISOString()
        },
        created_at: new Date().toISOString()
      }]);
      console.log('📝 [updateChemicalUsageLog] Audit log created');
    } catch (auditError) {
      console.warn('⚠️ [updateChemicalUsageLog] Audit log failed:', auditError?.message || auditError);
      // Don't fail the operation if audit logging fails
    }

    return { success: true, data };
  } catch (error) {
    console.error('❌ [updateChemicalUsageLog] Error:', error);
    throw error;
  }
};

export const deleteChemicalUsageLog = async (logId) => {
  try {
    console.log('🗑️ [deleteChemicalUsageLog] Starting deletion for ID:', logId);

    // STEP 1: Get current user for audit
    const { data: { user } } = await supabase.auth.getUser();
    const { data: userProfile } = await supabase
      .from('users')
      .select('username, role')
      .eq('id', user?.id)
      .single();

    // STEP 2: Get the usage log details before deletion
    const { data: usageLogData, error: fetchLogError } = await supabase
      .from('usage_logs')
      .select('*')
      .eq('id', logId)
      .single();

    if (fetchLogError) {
      console.error('❌ [deleteChemicalUsageLog] Failed to fetch usage log:', fetchLogError);
      throw fetchLogError;
    }

    console.log('📋 [deleteChemicalUsageLog] Usage log to delete:', usageLogData);

    // STEP 3: Check if junction tables exist, otherwise use simple delete
    let chemicalUsages = [];
    const { data: tableCheck } = await supabase
      .from('chemical_usage')
      .select('chemical_id, quantity')
      .eq('usage_log_id', logId)
      .limit(1);

    // If junction tables exist, handle them
    if (tableCheck !== null) {
      console.log('📋 [deleteChemicalUsageLog] Junction tables exist, handling...');
      
      // Get chemical usages to restore quantities
      const { data: usages, error: fetchUsagesError } = await supabase
        .from('chemical_usage')
        .select('chemical_id, quantity')
        .eq('usage_log_id', logId);

      if (!fetchUsagesError && usages) {
        chemicalUsages = usages;
        console.log('📋 [deleteChemicalUsageLog] Chemical usages to restore:', chemicalUsages);

        // Delete related equipment links
        await supabase
          .from('usage_log_equipment')
          .delete()
          .eq('usage_log_id', logId);

        // Delete chemical usage records
        await supabase
          .from('chemical_usage')
          .delete()
          .eq('usage_log_id', logId);

        // Restore chemical quantities
        for (const usage of chemicalUsages) {
          const { data: chemical } = await supabase
            .from('chemicals')
            .select('current_quantity')
            .eq('id', usage.chemical_id)
            .single();

          if (chemical) {
            const restoredQty = (parseFloat(chemical.current_quantity) || 0) + (parseFloat(usage.quantity) || 0);
            console.log(`♻️ Restoring quantity for chemical ${usage.chemical_id}: ${chemical.current_quantity} + ${usage.quantity} = ${restoredQty}`);

            await supabase
              .from('chemicals')
              .update({ current_quantity: restoredQty })
              .eq('id', usage.chemical_id);
          }
        }
      }
    } else {
      console.log('📋 [deleteChemicalUsageLog] No junction tables, using simple delete');
      
      // If item_type is chemical, restore the quantity
      if (usageLogData.item_type === 'chemical' && usageLogData.item_id && usageLogData.used_quantity) {
        const { data: chemical } = await supabase
          .from('chemicals')
          .select('current_quantity')
          .eq('id', usageLogData.item_id)
          .single();

        if (chemical) {
          const restoredQty = (parseFloat(chemical.current_quantity) || 0) + (parseFloat(usageLogData.used_quantity) || 0);
          console.log(`♻️ Restoring quantity for chemical ${usageLogData.item_id}: ${chemical.current_quantity} + ${usageLogData.used_quantity} = ${restoredQty}`);

          await supabase
            .from('chemicals')
            .update({ current_quantity: restoredQty })
            .eq('id', usageLogData.item_id);
          
          chemicalUsages = [{ chemical_id: usageLogData.item_id, quantity: usageLogData.used_quantity }];
        }
      }
    }

    // STEP 4: Delete the main usage log
    console.log('🗑️ [deleteChemicalUsageLog] Attempting to delete usage log...');
    const { error: deleteError } = await supabase
      .from('usage_logs')
      .delete()
      .eq('id', logId);

    if (deleteError) {
      console.error('❌ [deleteChemicalUsageLog] Deletion failed:', deleteError);
      console.error('❌ [deleteChemicalUsageLog] Error details:', JSON.stringify(deleteError, null, 2));
      return { success: false, error: deleteError.message || 'Delete operation blocked by database policies' };
    }

    console.log('✅ [deleteChemicalUsageLog] Usage log deleted successfully');

    // STEP 5: Log audit (non-blocking)
    try {
      await supabase.from('audit_logs').insert([{
        user_id: user?.id || null,
        action: 'DELETE',
        target: 'usage_log',
        metadata: {
          usage_log_id: logId,
          user_name: userProfile?.username || 'System',
          user_role: userProfile?.role || 'user',
          quick_details: `Date: ${usageLogData?.date || usageLogData?.created_at} • Location: ${usageLogData?.location || 'N/A'} • Restored ${chemicalUsages?.length || 0} chemical(s)`,
          restored_chemicals: chemicalUsages?.length || 0,
          item_type: usageLogData?.item_type,
          timestamp: new Date().toISOString()
        },
        created_at: new Date().toISOString()
      }]);
      console.log('📝 [deleteChemicalUsageLog] Audit log created');
    } catch (auditError) {
      console.warn('⚠️ [deleteChemicalUsageLog] Audit log failed:', auditError?.message || auditError);
      // Don't fail the operation if audit logging fails
    }

    return { success: true, deletedLog: usageLogData, restoredChemicals: chemicalUsages?.length || 0 };
  } catch (error) {
    console.error('❌ [deleteChemicalUsageLog] Error:', error);
    console.error('❌ [deleteChemicalUsageLog] Full error:', JSON.stringify(error, null, 2));
    return { success: false, error: error.message || 'Delete operation failed' };
  }
};

export const getOpenedChemicals = async () => {
  try {
    const { data, error } = await supabase
      .from('chemical_usage')
      .select('*')
      .eq('opened', true)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return data || [];
  } catch (error) {
    console.error('Error fetching opened chemicals:', error);
    throw error;
  }
};