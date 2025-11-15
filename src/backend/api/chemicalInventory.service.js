// =====================================================
// Chemicals Inventory System - CRUD Service
// Date: 2024-11-15
// Description: Complete CRUD operations with new schema
// =====================================================

import { supabase } from '../../lib/supabase/supabaseClient';

/**
 * Chemicals Inventory Service
 * 
 * New Schema Architecture:
 * - chemicals: Main inventory (all chemicals)
 * - opened_chemicals: Partially used chemicals
 * - expired_chemicals: Expired chemicals tracking
 * 
 * Features:
 * - Automatic quantity merging for same batch
 * - Automatic expired chemicals detection
 * - Opened bottles tracking with remaining amounts
 * - Immediate UI updates
 * - Comprehensive audit logging
 */
export const chemicalInventoryService = {

  // =====================================================
  // 1. ADD CHEMICAL
  // =====================================================
  
  /**
   * Add a new chemical or merge with existing batch
   * 
   * Logic:
   * 1. Check if chemical with same name+brand+batch exists
   * 2. If exists: add quantities together
   * 3. If new: insert as new record
   * 4. Check if expired and add to expired_chemicals
   * 5. Update UI immediately
   * 6. Log action in audit logs
   * 
   * @param {Object} newChemical - Chemical data
   * @param {Function} updateUI - Optional callback for UI update
   * @returns {Object} Result with success status and data
   */
  async addChemical(newChemical, updateUI) {
    try {
      // Get current user for audit
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('User not authenticated');

      // 1. Check for existing chemical with same name, brand, batch
      const { data: existing, error: searchError } = await supabase
        .from('chemicals')
        .select('*')
        .eq('name', newChemical.name)
        .eq('brandname', newChemical.brandname)
        .eq('batch_number', newChemical.batch_number)
        .maybeSingle();

      if (searchError) throw searchError;

      let result;
      let actionType;
      let chemicalId;

      if (existing) {
        // 2. MERGE: Add quantities to existing chemical
        const updatedInitial = parseInt(existing.initial_quantity) + parseInt(newChemical.initial_quantity);
        const updatedCurrent = parseInt(existing.current_quantity) + parseInt(newChemical.initial_quantity);

        const { data: updated, error: updateError } = await supabase
          .from('chemicals')
          .update({
            initial_quantity: updatedInitial,
            current_quantity: updatedCurrent,
            updated_at: new Date().toISOString()
          })
          .eq('id', existing.id)
          .select()
          .single();

        if (updateError) throw updateError;

        result = updated;
        actionType = 'MERGED';
        chemicalId = existing.id;

        console.log(`✓ Merged quantities: ${existing.current_quantity} + ${newChemical.initial_quantity} = ${updatedCurrent}`);
      } else {
        // 3. NEW: Insert as new chemical
        const chemicalData = {
          ...newChemical,
          current_quantity: newChemical.initial_quantity,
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
        actionType = 'CREATED';
        chemicalId = inserted.id;

        console.log(`✓ Created new chemical: ${inserted.name}`);
      }

      // 4. Check if expired and add to expired_chemicals
      const today = new Date().toISOString().split('T')[0];
      const isExpired = result.expiration_date && result.expiration_date < today;

      if (isExpired) {
        // Check if already in expired_chemicals
        const { data: expiredExists } = await supabase
          .from('expired_chemicals')
          .select('id, quantity')
          .eq('chemical_id', chemicalId)
          .maybeSingle();

        if (expiredExists) {
          // Update existing expired record
          await supabase
            .from('expired_chemicals')
            .update({
              quantity: expiredExists.quantity + parseInt(newChemical.initial_quantity),
              updated_at: new Date().toISOString()
            })
            .eq('id', expiredExists.id);
        } else {
          // Create new expired record
          await supabase
            .from('expired_chemicals')
            .insert([{
              chemical_id: chemicalId,
              expiration_date: result.expiration_date,
              quantity: result.current_quantity,
              created_at: new Date().toISOString()
            }]);
        }

        console.log(`⚠ Chemical is expired: ${result.expiration_date}`);
      }

      // 5. Update UI immediately
      if (updateUI && typeof updateUI === 'function') {
        updateUI(chemicalId, result);
      }

      // 6. Log in audit logs
      await this._logAudit({
        user_id: user.id,
        action: 'INSERT',
        target: 'chemical',
        metadata: {
          chemical_id: chemicalId,
          action_type: actionType,
          name: result.name,
          batch_number: result.batch_number,
          quantity_added: newChemical.initial_quantity,
          total_quantity: result.current_quantity,
          is_expired: isExpired,
          timestamp: new Date().toISOString()
        }
      });

      return {
        success: true,
        data: result,
        actionType,
        isExpired,
        message: `Chemical ${actionType === 'MERGED' ? 'merged' : 'added'} successfully${isExpired ? ' (EXPIRED)' : ''}`
      };

    } catch (error) {
      console.error('❌ Failed to add chemical:', error);
      return {
        success: false,
        error: error.message
      };
    }
  },

  // =====================================================
  // 2. LOG CHEMICAL USAGE
  // =====================================================

  /**
   * Log chemical usage and handle opened bottles
   * 
   * Logic:
   * 1. Fetch current chemical data
   * 2. Validate quantity available
   * 3. Reduce current_quantity immediately
   * 4. If remaining amount > 0: add/update opened_chemicals
   * 5. Track number of opened bottles
   * 6. Update UI immediately
   * 7. Log action in audit logs
   * 
   * @param {string} chemicalId - UUID of chemical
   * @param {Object} usageData - Usage information
   * @param {Function} updateUI - Optional callback for UI update
   * @returns {Object} Result with success status and data
   */
  async logUsage(chemicalId, usageData, updateUI) {
    try {
      const {
        quantity_used,
        remaining_amount = 0,
        number_of_opened_bottles = 1,
        location,
        notes
      } = usageData;

      // Get current user
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('User not authenticated');

      // 1. Fetch current chemical
      const { data: chemical, error: fetchError } = await supabase
        .from('chemicals')
        .select('*')
        .eq('id', chemicalId)
        .single();

      if (fetchError) throw fetchError;
      if (!chemical) throw new Error('Chemical not found');

      // 2. Validate quantity
      if (parseInt(chemical.current_quantity) < parseInt(quantity_used)) {
        throw new Error(
          `Insufficient quantity. Available: ${chemical.current_quantity}, Requested: ${quantity_used}`
        );
      }

      // 3. Reduce current_quantity
      const newQuantity = parseInt(chemical.current_quantity) - parseInt(quantity_used);

      const { data: updated, error: updateError } = await supabase
        .from('chemicals')
        .update({
          current_quantity: newQuantity,
          updated_at: new Date().toISOString()
        })
        .eq('id', chemicalId)
        .select()
        .single();

      if (updateError) throw updateError;

      console.log(`✓ Reduced quantity: ${chemical.current_quantity} → ${newQuantity}`);

      // 4. Handle opened chemicals (if partially used)
      let openedChemicalRecord = null;
      
      if (remaining_amount > 0) {
        // Check if opened_chemical record exists
        const { data: existingOpened } = await supabase
          .from('opened_chemicals')
          .select('*')
          .eq('chemical_id', chemicalId)
          .maybeSingle();

        if (existingOpened) {
          // Update existing opened record
          const { data: updatedOpened, error: openedError } = await supabase
            .from('opened_chemicals')
            .update({
              remaining_amount: parseFloat(existingOpened.remaining_amount) + parseFloat(remaining_amount),
              number_of_opened_bottles: existingOpened.number_of_opened_bottles + number_of_opened_bottles,
              updated_at: new Date().toISOString()
            })
            .eq('id', existingOpened.id)
            .select()
            .single();

          if (openedError) throw openedError;
          openedChemicalRecord = updatedOpened;

          console.log(`✓ Updated opened chemical: +${number_of_opened_bottles} bottles, +${remaining_amount} remaining`);
        } else {
          // Create new opened record
          const { data: newOpened, error: openedError } = await supabase
            .from('opened_chemicals')
            .insert([{
              chemical_id: chemicalId,
              remaining_amount: parseFloat(remaining_amount),
              number_of_opened_bottles: number_of_opened_bottles,
              date_opened: new Date().toISOString().split('T')[0],
              created_at: new Date().toISOString()
            }])
            .select()
            .single();

          if (openedError) throw openedError;
          openedChemicalRecord = newOpened;

          console.log(`✓ Created opened chemical record: ${number_of_opened_bottles} bottles, ${remaining_amount} remaining`);
        }
      }

      // 5. Update UI immediately
      if (updateUI && typeof updateUI === 'function') {
        updateUI(chemicalId, updated, openedChemicalRecord);
      }

      // 6. Log in audit logs
      await this._logAudit({
        user_id: user.id,
        action: 'UPDATE',
        target: 'chemical_usage',
        metadata: {
          chemical_id: chemicalId,
          chemical_name: chemical.name,
          quantity_used,
          previous_quantity: chemical.current_quantity,
          new_quantity: newQuantity,
          remaining_amount,
          number_of_opened_bottles,
          has_remaining: remaining_amount > 0,
          location,
          notes,
          timestamp: new Date().toISOString()
        }
      });

      return {
        success: true,
        updatedChemical: updated,
        openedChemical: openedChemicalRecord,
        hasRemaining: remaining_amount > 0,
        message: `Used ${quantity_used} units. ${remaining_amount > 0 ? `${number_of_opened_bottles} bottle(s) opened with ${remaining_amount} remaining.` : 'Fully consumed.'}`
      };

    } catch (error) {
      console.error('❌ Failed to log usage:', error);
      return {
        success: false,
        error: error.message
      };
    }
  },

  // =====================================================
  // 3. DELETE CHEMICAL
  // =====================================================

  /**
   * Delete a chemical completely from system
   * 
   * Logic:
   * 1. Fetch chemical data for audit
   * 2. Delete from chemicals (CASCADE removes opened/expired)
   * 3. Update UI immediately
   * 4. Log deletion in audit logs
   * 
   * @param {string} chemicalId - UUID of chemical to delete
   * @param {Function} updateUI - Optional callback for UI update
   * @returns {Object} Result with success status
   */
  async deleteChemical(chemicalId, updateUI) {
    try {
      // Get current user
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('User not authenticated');

      // 1. Fetch chemical data for audit
      const { data: chemical, error: fetchError } = await supabase
        .from('chemicals')
        .select('*')
        .eq('id', chemicalId)
        .single();

      if (fetchError) throw fetchError;
      if (!chemical) throw new Error('Chemical not found');

      // 2. Delete chemical (CASCADE will handle opened_chemicals and expired_chemicals)
      const { error: deleteError } = await supabase
        .from('chemicals')
        .delete()
        .eq('id', chemicalId);

      if (deleteError) throw deleteError;

      console.log(`✓ Deleted chemical: ${chemical.name} (${chemical.batch_number})`);
      console.log(`  ↳ Cascaded deletions: opened_chemicals, expired_chemicals`);

      // 3. Update UI immediately
      if (updateUI && typeof updateUI === 'function') {
        updateUI(chemicalId, chemical);
      }

      // 4. Log in audit logs
      await this._logAudit({
        user_id: user.id,
        action: 'DELETE',
        target: 'chemical',
        metadata: {
          chemical_id: chemicalId,
          name: chemical.name,
          batch_number: chemical.batch_number,
          brandname: chemical.brandname,
          quantity_at_deletion: chemical.current_quantity,
          location: chemical.location,
          timestamp: new Date().toISOString()
        }
      });

      return {
        success: true,
        deletedChemical: chemical,
        message: `Chemical "${chemical.name}" deleted successfully`
      };

    } catch (error) {
      console.error('❌ Failed to delete chemical:', error);
      return {
        success: false,
        error: error.message
      };
    }
  },

  // =====================================================
  // 4. GET CHEMICALS (WITH JOINS)
  // =====================================================

  /**
   * Fetch all chemicals with opened and expired information
   * 
   * @returns {Array} Array of chemicals with related data
   */
  async getChemicals() {
    try {
      const { data, error } = await supabase
        .from('chemicals')
        .select(`
          *,
          opened_chemicals (
            id,
            remaining_amount,
            number_of_opened_bottles,
            date_opened
          ),
          expired_chemicals (
            id,
            expiration_date,
            quantity
          )
        `)
        .order('name', { ascending: true });

      if (error) throw error;

      console.log(`✓ Fetched ${data?.length || 0} chemicals`);
      return data || [];

    } catch (error) {
      console.error('❌ Failed to fetch chemicals:', error);
      return [];
    }
  },

  // =====================================================
  // 5. GET EXPIRED CHEMICALS
  // =====================================================

  /**
   * Get all expired chemicals
   * 
   * @returns {Array} Array of expired chemicals with details
   */
  async getExpiredChemicals() {
    try {
      const { data, error } = await supabase
        .from('expired_chemicals')
        .select(`
          *,
          chemicals (*)
        `)
        .order('expiration_date', { ascending: true });

      if (error) throw error;

      console.log(`✓ Fetched ${data?.length || 0} expired chemicals`);
      return data || [];

    } catch (error) {
      console.error('❌ Failed to fetch expired chemicals:', error);
      return [];
    }
  },

  // =====================================================
  // 6. GET OPENED CHEMICALS
  // =====================================================

  /**
   * Get all opened (partially used) chemicals
   * 
   * @returns {Array} Array of opened chemicals with details
   */
  async getOpenedChemicals() {
    try {
      const { data, error } = await supabase
        .from('opened_chemicals')
        .select(`
          *,
          chemicals (*)
        `)
        .order('date_opened', { ascending: false });

      if (error) throw error;

      console.log(`✓ Fetched ${data?.length || 0} opened chemicals`);
      return data || [];

    } catch (error) {
      console.error('❌ Failed to fetch opened chemicals:', error);
      return [];
    }
  },

  // =====================================================
  // 7. GET LOW STOCK CHEMICALS
  // =====================================================

  /**
   * Get chemicals below low stock threshold
   * 
   * @returns {Array} Array of low stock chemicals
   */
  async getLowStockChemicals() {
    try {
      const { data, error } = await supabase
        .from('chemicals')
        .select('*')
        .lte('current_quantity', supabase.raw('low_stock_threshold'))
        .order('current_quantity', { ascending: true });

      if (error) throw error;

      console.log(`✓ Fetched ${data?.length || 0} low stock chemicals`);
      return data || [];

    } catch (error) {
      console.error('❌ Failed to fetch low stock chemicals:', error);
      return [];
    }
  },

  // =====================================================
  // 8. CHECK AND UPDATE EXPIRED CHEMICALS
  // =====================================================

  /**
   * Manually trigger expired chemicals detection
   * (Usually runs automatically via database function)
   * 
   * @returns {Object} Result with count of expired found
   */
  async checkExpiredChemicals() {
    try {
      const { data, error } = await supabase
        .rpc('check_and_move_expired_chemicals');

      if (error) throw error;

      console.log(`✓ Checked for expired chemicals`);
      return {
        success: true,
        message: 'Expired chemicals check completed'
      };

    } catch (error) {
      console.error('❌ Failed to check expired chemicals:', error);
      return {
        success: false,
        error: error.message
      };
    }
  },

  // =====================================================
  // INTERNAL HELPER METHODS
  // =====================================================

  /**
   * Internal method to log actions to audit_logs
   * 
   * @private
   * @param {Object} auditData - Audit log data
   */
  async _logAudit(auditData) {
    try {
      const { error } = await supabase
        .from('audit_logs')
        .insert([{
          ...auditData,
          created_at: new Date().toISOString()
        }]);

      if (error) {
        console.warn('⚠ Audit logging failed:', error.message);
      }
    } catch (error) {
      console.warn('⚠ Audit logging error:', error);
    }
  }
};

// Export for use in React components
export default chemicalInventoryService;
