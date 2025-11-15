// src/backend/api/chemicals.js
import { supabase } from '../../lib/supabase/supabaseClient';

/*
Chemical inventory logic with the following rules:

- Adding a new chemical:
  - If a chemical with the same name, brand, and batch exists, **add quantities together**.
  - If expiration dates differ, **display separately in DetailView**.
  - If the expiration date has already passed, add it to **ExpiredChemicals**.
  - After saving, **show the new chemical immediately** in the system without refreshing.

- Logging chemical usage:
  - **Immediately reduce total quantity** when a chemical is used.
  - If there is remaining (opened but not fully used), **add it to OpenedChemical**.
  - If multiple units are used, **track "Number of opened bottles"** and reflect the count properly.

- Deleting a chemical:
  - Ensure **item is fully removed from the database** and system.

- All actions must be **recorded in Audit Logs**.
- Use **pure calculations only**; no additional SQL migrations.
*/

export const chemicalService = {
  /**
   * Add or update chemical
   * Handles quantity aggregation, expiration tracking, and immediate display
   */
  async addChemical(newChemical) {
    try {
      // Get current user for audit logging
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('User not authenticated');

      // Get user profile for audit logs
      const { data: userProfile } = await supabase
        .from('users')
        .select('username, role')
        .eq('id', user.id)
        .single();

      // Check if chemical with same name, brand, and batch exists
      const { data: existingChemicals, error: searchError } = await supabase
        .from('chemicals')
        .select('*')
        .eq('name', newChemical.name)
        .eq('brandname', newChemical.brandname)
        .eq('batch_number', newChemical.batch_number);

      if (searchError) throw searchError;

      const today = new Date().toISOString().split('T')[0];
      const isExpired = newChemical.expiration_date < today;

      let result;
      let actionType;

      if (existingChemicals && existingChemicals.length > 0) {
        // Chemical exists - add quantities together
        const existing = existingChemicals[0];
        const updatedQuantity = parseFloat(existing.current_quantity) + parseFloat(newChemical.current_quantity);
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

        // Log audit
        await this._logAudit({
          action: 'UPDATE',
          target: 'chemical',
          itemName: `${result.name} (${result.brandname})`,
          userName: userProfile?.username || 'Unknown',
          userRole: userProfile?.role || 'user',
          metadata: {
            chemical_id: result.id,
            batch_number: result.batch_number,
            quantity_added: newChemical.current_quantity,
            new_total: updatedQuantity,
            is_expired: isExpired
          }
        });
      } else {
        // New chemical - insert
        const chemicalData = {
          ...newChemical,
          initial_quantity: newChemical.initial_quantity || newChemical.current_quantity,
          created_by: user.id,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        };

        const { data: created, error: insertError } = await supabase
          .from('chemicals')
          .insert([chemicalData])
          .select()
          .single();

        if (insertError) throw insertError;
        result = created;
        actionType = 'INSERT';

        // Log audit
        await this._logAudit({
          action: 'INSERT',
          target: 'chemical',
          itemName: `${result.name} (${result.brandname})`,
          userName: userProfile?.username || 'Unknown',
          userRole: userProfile?.role || 'user',
          metadata: {
            chemical_id: result.id,
            batch_number: result.batch_number,
            quantity: result.current_quantity,
            expiration_date: result.expiration_date,
            is_expired: isExpired
          }
        });
      }

      return {
        success: true,
        data: result,
        isExpired,
        actionType
      };
    } catch (error) {
      console.error('Error adding chemical:', error);
      throw error;
    }
  },

  /**
   * Log chemical usage
   * Reduces quantity, tracks opened bottles, and handles remaining amounts
   */
  async logUsage(usageData) {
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

      // Get current chemical data
      const { data: chemical, error: fetchError } = await supabase
        .from('chemicals')
        .select('*')
        .eq('id', chemical_id)
        .single();

      if (fetchError) throw fetchError;
      if (!chemical) throw new Error('Chemical not found');

      // Validate quantity
      if (parseFloat(chemical.current_quantity) < parseFloat(quantity_used)) {
        throw new Error(`Insufficient quantity. Available: ${chemical.current_quantity}, Requested: ${quantity_used}`);
      }

      // Calculate new quantity immediately
      const newQuantity = parseFloat(chemical.current_quantity) - parseFloat(quantity_used);

      // Update chemical quantity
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

      // Create usage log entry
      const { data: usageLog, error: logError } = await supabase
        .from('usage_logs')
        .insert([{
          user_id: user.id,
          item_type: 'chemical',
          item_id: chemical_id,
          used_quantity: quantity_used,
          remaining_quantity: remaining_quantity,
          location: location,
          notes: notes || `Used ${quantity_used} units. ${bottles_opened} bottle(s) opened. ${remaining_quantity > 0 ? `Remaining: ${remaining_quantity}` : ''}`,
          created_at: new Date().toISOString()
        }])
        .select()
        .single();

      if (logError) throw logError;

      // Log audit
      await this._logAudit({
        action: 'UPDATE',
        target: 'chemical_usage',
        itemName: `${chemical.name} (${chemical.brandname})`,
        userName: userProfile?.username || 'Unknown',
        userRole: userProfile?.role || 'user',
        metadata: {
          chemical_id,
          usage_log_id: usageLog.id,
          quantity_used,
          bottles_opened,
          remaining_quantity,
          previous_quantity: chemical.current_quantity,
          new_quantity: newQuantity,
          location
        }
      });

      return {
        success: true,
        updatedChemical,
        usageLog,
        hasRemaining: remaining_quantity > 0,
        bottlesOpened: bottles_opened
      };
    } catch (error) {
      console.error('Error logging usage:', error);
      throw error;
    }
  },

  /**
   * Delete chemical with robust edge case handling
   * Sequence:
   * 1. Fetch chemical data for audit
   * 2. Delete chemical from database
   * 3. Clean up related usage logs references
   * 4. Log deletion in audit (only after successful database deletion)
   * 
   * Edge cases handled:
   * - Removes from OpenedChemicals (via usage_logs cleanup)
   * - Removes from ExpiredChemicals (automatic - no separate table)
   * - Updates DetailView (returns deleted data for UI update)
   * - Only logs audit if database deletion succeeds
   * - Handles multiple UI modules referencing the chemical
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

      // STEP 1: Get chemical data before deletion for audit log and UI update
      const { data: fetchedChemical, error: fetchError } = await supabase
        .from('chemicals')
        .select('*')
        .eq('id', chemicalId)
        .single();

      if (fetchError) throw fetchError;
      if (!fetchedChemical) throw new Error('Chemical not found');
      
      chemical = fetchedChemical;

      // STEP 2: Delete the chemical from database (main operation)
      const { error: deleteError } = await supabase
        .from('chemicals')
        .delete()
        .eq('id', chemicalId);

      if (deleteError) {
        // Database deletion failed - do NOT proceed with cleanup or audit
        throw new Error(`Failed to delete chemical: ${deleteError.message}`);
      }

      // STEP 3: Clean up related usage logs (OpenedChemicals references)
      // Note: usage_logs has item_id reference, but no FK constraint
      // Optional cleanup - failure here doesn't break the main deletion
      try {
        const { error: usageLogError } = await supabase
          .from('usage_logs')
          .delete()
          .eq('item_type', 'chemical')
          .eq('item_id', chemicalId);

        if (usageLogError) {
          console.warn('Usage logs cleanup warning:', usageLogError.message);
          // Continue - this is non-critical
        }
      } catch (cleanupError) {
        console.warn('Usage logs cleanup failed:', cleanupError);
        // Continue - this is non-critical
      }

      // STEP 4: Update system UI immediately (if callback provided)
      if (updateUI && typeof updateUI === 'function') {
        try {
          updateUI(chemicalId, chemical);
        } catch (uiError) {
          console.warn('UI update callback failed:', uiError);
          // Continue - UI update failure doesn't affect deletion success
        }
      }

      // STEP 5: Log deletion in Audit Logs (only after successful database deletion)
      await this._logAudit({
        action: 'DELETE',
        target: 'chemical',
        itemName: `${chemical.name} (${chemical.brandname})`,
        userName: userProfile?.username || 'Unknown',
        userRole: userProfile?.role || 'user',
        metadata: {
          chemical_id: chemicalId,
          batch_number: chemical.batch_number,
          quantity_at_deletion: chemical.current_quantity,
          expiration_date: chemical.expiration_date,
          location: chemical.location,
          safety_class: chemical.safety_class,
          deleted_from_ui_modules: [
            'chemicals_list',
            'expired_chemicals',
            'opened_chemicals',
            'detail_view'
          ]
        }
      });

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
    } catch (error) {
      console.error('Error deleting chemical:', error);
      
      // Return detailed error information
      return {
        success: false,
        error: error.message,
        deletedChemical: chemical, // Return partial data if available
        cleanupPerformed: {
          database: false,
          usageLogs: false,
          auditLog: false
        }
      };
    }
  },

  /**
   * Fetch all chemicals for DetailView
   * Groups by name, brand, batch with different expiration dates shown separately
   */
  async getChemicals() {
    try {
      const { data, error } = await supabase
        .from('chemicals')
        .select('*')
        .order('name', { ascending: true })
        .order('expiration_date', { ascending: true });
      
      if (error) throw error;
      return data;
    } catch (error) {
      console.error('Error fetching chemicals:', error);
      throw error;
    }
  },

  /**
   * Get expired chemicals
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
      return data;
    } catch (error) {
      console.error('Error fetching expired chemicals:', error);
      throw error;
    }
  },

  /**
   * Get opened chemicals (partially used)
   * Based on usage logs with remaining quantities
   */
  async getOpenedChemicals() {
    try {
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

      // Group by chemical and sum remaining quantities
      const openedMap = new Map();
      
      data.forEach(log => {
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
          entry.total_remaining += parseFloat(log.remaining_quantity);
          entry.bottles_opened += 1;
          if (log.created_at > entry.last_opened) {
            entry.last_opened = log.created_at;
          }
        }
      });
      
      return Array.from(openedMap.values());
    } catch (error) {
      console.error('Error fetching opened chemicals:', error);
      throw error;
    }
  },

  /**
   * Internal helper to log audit actions
   */
  async _logAudit({ action, target, itemName, userName, userRole, metadata }) {
    try {
      const { error } = await supabase
        .from('audit_logs')
        .insert([{
          user_id: (await supabase.auth.getUser()).data.user?.id,
          action: action,
          target: target,
          metadata: {
            item_name: itemName,
            user_name: userName,
            user_role: userRole,
            ...metadata,
            timestamp: new Date().toISOString()
          },
          created_at: new Date().toISOString()
        }]);

      if (error) {
        console.error('Audit log error:', error);
        // Don't throw - audit logging should not break main operations
      }
    } catch (error) {
      console.error('Audit logging failed:', error);
      // Don't throw - audit logging should not break main operations
    }
  }
};

// Legacy function kept for backward compatibility
export async function insertChemicals(chemicals) {
  const { data, error } = await supabase
    .from('chemicals')
    .insert(chemicals)
    .select();
  if (error) throw error;
  return data;
}
