// src/backend/api/chemicals.corrected.js
// CORRECTED VERSION - Works with actual database schema
import { supabase } from '../../lib/supabase/supabaseClient';

/*
IMPORTANT: This corrected version aligns with your actual database schema.

Your database DOES NOT have these tables:
- ❌ opened_chemicals
- ❌ expired_chemicals

Your database HAS these tables:
- ✅ chemicals (main table)
- ✅ usage_logs (tracks usage with remaining_quantity)
- ✅ audit_logs (tracks all actions)

OpenedChemicals and ExpiredChemicals are QUERY-BASED, not separate tables.
*/

export const chemicalService = {
  /**
   * Add a new chemical or merge with existing
   * CORRECTED: Handles expired chemicals without separate table
   */
  async addChemical(newChemical, options = {}) {
    const { updateUI } = options;
    
    try {
      // Get current user for audit logging
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('User not authenticated');

      const { data: userProfile } = await supabase
        .from('users')
        .select('username, role')
        .eq('id', user.id)
        .single();

      // 1. Check if a chemical with same name, brand, batch exists
      const { data: existingChemicals, error: fetchError } = await supabase
        .from('chemicals')
        .select('*')
        .eq('name', newChemical.name)
        .eq('brandname', newChemical.brandname)
        .eq('batch_number', newChemical.batch_number);

      if (fetchError) throw fetchError;

      // 2. Check if expired (but STILL ADD to chemicals table)
      const today = new Date().toISOString().split('T')[0];
      const isExpired = newChemical.expiration_date < today;

      let result;
      let actionType;

      if (existingChemicals && existingChemicals.length > 0) {
        // Merge quantities
        const existing = existingChemicals[0];
        const updatedQuantity = parseFloat(existing.current_quantity) + parseFloat(newChemical.current_quantity || newChemical.initial_quantity);
        const updatedInitialQuantity = parseFloat(existing.initial_quantity) + parseFloat(newChemical.initial_quantity || newChemical.current_quantity);

        const { data: updated, error: updateError } = await supabase
          .from('chemicals')
          .update({
            current_quantity: updatedQuantity,
            initial_quantity: updatedInitialQuantity,
            updated_at: new Date().toISOString()
          })
          .eq('id', existing.id)
          .select()
          .single();

        if (updateError) throw updateError;
        result = updated;
        actionType = 'UPDATE';

        // Update UI immediately
        if (updateUI && typeof updateUI === 'function') {
          updateUI(existing.id, result);
        }
      } else {
        // Insert as new chemical (even if expired)
        const chemicalData = {
          ...newChemical,
          initial_quantity: newChemical.initial_quantity || newChemical.current_quantity,
          created_by: user.id,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        };

        const { data: inserted, error: insertError } = await supabase
          .from('chemicals')
          .insert([chemicalData])
          .select()
          .single();

        if (insertError) throw insertError;
        result = inserted;
        actionType = 'INSERT';

        // Update UI immediately
        if (updateUI && typeof updateUI === 'function') {
          updateUI(inserted.id, result);
        }
      }

      // 3. Log action in Audit Logs
      await supabase.from('audit_logs').insert([{
        user_id: user.id,
        action: actionType,
        target: 'chemical',
        metadata: {
          item_name: `${result.name} (${result.brandname})`,
          user_name: userProfile?.username || 'Unknown',
          user_role: userProfile?.role || 'user',
          chemical_id: result.id,
          batch_number: result.batch_number,
          quantity_added: newChemical.current_quantity || newChemical.initial_quantity,
          new_total: result.current_quantity,
          is_expired: isExpired,
          timestamp: new Date().toISOString()
        },
        created_at: new Date().toISOString()
      }]);

      return {
        success: true,
        data: result,
        isExpired,
        actionType,
        message: isExpired 
          ? `Chemical added but is EXPIRED (expires: ${newChemical.expiration_date})`
          : `Chemical ${actionType === 'UPDATE' ? 'updated' : 'added'} successfully`
      };

    } catch (err) {
      console.error('Failed to add chemical:', err);
      return {
        success: false,
        error: err.message
      };
    }
  },

  /**
   * Log chemical usage
   * CORRECTED: Uses usage_logs table instead of opened_chemicals
   */
  async logUsage(usageData, options = {}) {
    const { updateUI } = options;
    
    try {
      const {
        chemical_id,
        quantity_used,
        remaining_quantity = 0,
        location,
        notes,
        bottles_opened = 1
      } = usageData;

      // Get current user
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('User not authenticated');

      const { data: userProfile } = await supabase
        .from('users')
        .select('username, role')
        .eq('id', user.id)
        .single();

      // 1. Fetch current chemical
      const { data: chemicalData, error: fetchError } = await supabase
        .from('chemicals')
        .select('*')
        .eq('id', chemical_id)
        .single();

      if (fetchError) throw fetchError;
      if (!chemicalData) throw new Error('Chemical not found');

      // Validate quantity
      if (parseFloat(chemicalData.current_quantity) < parseFloat(quantity_used)) {
        throw new Error(`Insufficient quantity. Available: ${chemicalData.current_quantity}, Requested: ${quantity_used}`);
      }

      // 2. Reduce total quantity immediately
      const newQuantity = parseFloat(chemicalData.current_quantity) - parseFloat(quantity_used);

      const { data: updatedChemical, error: updateError } = await supabase
        .from('chemicals')
        .update({
          current_quantity: newQuantity,
          updated_at: new Date().toISOString()
        })
        .eq('id', chemical_id)
        .select()
        .single();

      if (updateError) throw updateError;

      // 3. Create usage log entry (this is how we track opened bottles)
      // If remaining_quantity > 0, this chemical will appear in OpenedChemicals query
      const { data: usageLog, error: logError } = await supabase
        .from('usage_logs')
        .insert([{
          user_id: user.id,
          item_type: 'chemical',
          item_id: chemical_id,
          used_quantity: quantity_used,
          remaining_quantity: remaining_quantity,
          location: location,
          notes: notes || `Used ${quantity_used} units. ${bottles_opened} bottle(s) opened.${remaining_quantity > 0 ? ` Remaining: ${remaining_quantity}` : ''}`,
          created_at: new Date().toISOString()
        }])
        .select()
        .single();

      if (logError) throw logError;

      // 4. Update UI immediately
      if (updateUI && typeof updateUI === 'function') {
        updateUI(chemical_id, updatedChemical);
      }

      // 5. Log usage in Audit Logs
      await supabase.from('audit_logs').insert([{
        user_id: user.id,
        action: 'UPDATE',
        target: 'chemical_usage',
        metadata: {
          item_name: `${chemicalData.name} (${chemicalData.brandname})`,
          user_name: userProfile?.username || 'Unknown',
          user_role: userProfile?.role || 'user',
          chemical_id,
          usage_log_id: usageLog.id,
          quantity_used,
          bottles_opened,
          remaining_quantity,
          previous_quantity: chemicalData.current_quantity,
          new_quantity: newQuantity,
          location,
          timestamp: new Date().toISOString()
        },
        created_at: new Date().toISOString()
      }]);

      return {
        success: true,
        updatedChemical,
        usageLog,
        hasRemaining: remaining_quantity > 0,
        bottlesOpened: bottles_opened,
        message: `Used ${quantity_used} units. ${remaining_quantity > 0 ? 'Bottle opened and tracked.' : 'Fully consumed.'}`
      };

    } catch (err) {
      console.error('Failed to log chemical usage:', err);
      return {
        success: false,
        error: err.message
      };
    }
  },

  /**
   * Delete a chemical
   * CORRECTED: No opened_chemicals or expired_chemicals tables to clean
   */
  async deleteChemical(chemicalId, options = {}) {
    const { updateUI } = options;
    let chemical = null;

    try {
      // Get current user
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('User not authenticated');

      const { data: userProfile } = await supabase
        .from('users')
        .select('username, role')
        .eq('id', user.id)
        .single();

      // 1. Get chemical data before deletion
      const { data: fetchedChemical, error: fetchError } = await supabase
        .from('chemicals')
        .select('*')
        .eq('id', chemicalId)
        .single();

      if (fetchError) throw fetchError;
      if (!fetchedChemical) throw new Error('Chemical not found');

      chemical = fetchedChemical;

      // 2. Delete from chemicals table (main operation)
      const { error: delError } = await supabase
        .from('chemicals')
        .delete()
        .eq('id', chemicalId);

      if (delError) throw new Error(`Failed to delete chemical: ${delError.message}`);

      // 3. Clean up usage_logs (removes OpenedChemicals references)
      // This is optional cleanup - failure doesn't break deletion
      try {
        await supabase
          .from('usage_logs')
          .delete()
          .eq('item_type', 'chemical')
          .eq('item_id', chemicalId);
      } catch (cleanupError) {
        console.warn('Usage logs cleanup warning:', cleanupError);
      }

      // 4. Update UI immediately
      if (updateUI && typeof updateUI === 'function') {
        updateUI(chemicalId, chemical);
      }

      // 5. Log deletion in Audit Logs (only after successful deletion)
      await supabase.from('audit_logs').insert([{
        user_id: user.id,
        action: 'DELETE',
        target: 'chemical',
        metadata: {
          item_name: `${chemical.name} (${chemical.brandname})`,
          user_name: userProfile?.username || 'Unknown',
          user_role: userProfile?.role || 'user',
          chemical_id: chemicalId,
          batch_number: chemical.batch_number,
          quantity_at_deletion: chemical.current_quantity,
          expiration_date: chemical.expiration_date,
          timestamp: new Date().toISOString()
        },
        created_at: new Date().toISOString()
      }]);

      return {
        success: true,
        deletedChemical: chemical,
        cleanupPerformed: {
          database: true,
          usageLogs: true,
          auditLog: true
        },
        message: `Chemical "${chemical.name}" (${chemical.brandname}) deleted successfully`
      };

    } catch (err) {
      console.error('Failed to delete chemical:', err);
      return {
        success: false,
        error: err.message,
        deletedChemical: chemical,
        cleanupPerformed: {
          database: false,
          usageLogs: false,
          auditLog: false
        }
      };
    }
  },

  /**
   * Fetch all chemicals
   * CORRECTED: No joins to non-existent tables
   */
  async getChemicals() {
    try {
      const { data, error } = await supabase
        .from('chemicals')
        .select('*')
        .order('name', { ascending: true })
        .order('expiration_date', { ascending: true });

      if (error) throw error;
      return data || [];
    } catch (err) {
      console.error('Failed to fetch chemicals:', err);
      return [];
    }
  },

  /**
   * Get expired chemicals (query-based, not a separate table)
   */
  async getExpiredChemicals() {
    try {
      const today = new Date().toISOString().split('T')[0];

      const { data, error } = await supabase
        .from('chemicals')
        .select('*')
        .lt('expiration_date', today)
        .order('expiration_date', { ascending: true });

      if (error) throw error;
      return data || [];
    } catch (err) {
      console.error('Failed to fetch expired chemicals:', err);
      return [];
    }
  },

  /**
   * Get opened chemicals (query-based from usage_logs)
   */
  async getOpenedChemicals() {
    try {
      // Query usage_logs where remaining_quantity > 0
      const { data, error } = await supabase
        .from('usage_logs')
        .select(`
          *,
          chemicals (*)
        `)
        .eq('item_type', 'chemical')
        .gt('remaining_quantity', 0)
        .order('created_at', { ascending: false });

      if (error) throw error;

      // Group by chemical and aggregate data
      const openedMap = new Map();

      (data || []).forEach(log => {
        if (log.chemicals) {
          const key = log.item_id;
          if (!openedMap.has(key)) {
            openedMap.set(key, {
              ...log.chemicals,
              total_remaining: 0,
              bottles_opened: 0,
              last_opened: log.created_at
            });
          }
          const entry = openedMap.get(key);
          entry.total_remaining += parseFloat(log.remaining_quantity || 0);
          entry.bottles_opened += 1;
          if (log.created_at > entry.last_opened) {
            entry.last_opened = log.created_at;
          }
        }
      });

      return Array.from(openedMap.values());
    } catch (err) {
      console.error('Failed to fetch opened chemicals:', err);
      return [];
    }
  }
};
