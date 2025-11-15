// =====================================================
// Chemicals Inventory System - Complete CRUD Service
// Date: 2024-11-15
// Schema: chemicals, opened_chemicals, expired_chemicals
// =====================================================

import { supabase } from '../../lib/supabase/supabaseClient';

/**
 * Complete Chemical Inventory CRUD Service
 * 
 * This service handles ALL chemical operations with proper:
 * - Data correctness first (database operations complete before UI updates)
 * - Immediate UI updates via callbacks
 * - Comprehensive audit logging
 * - Edge case handling (zero quantities, multiple bottles, expired chemicals)
 * - Proper table relationships (chemicals, opened_chemicals, expired_chemicals)
 * 
 * Schema:
 * - chemicals: Main inventory (id, name, batch_number, brandname, current_quantity, expiration_date, etc.)
 * - opened_chemicals: Partially used chemicals (chemical_id FK, remaining_amount, number_of_opened_bottles)
 * - expired_chemicals: Expired chemicals tracking (chemical_id FK, expiration_date, quantity)
 * - usage_logs: Usage history (user_id, item_id, used_quantity, remaining_quantity)
 * - audit_logs: Audit trail (user_id, action, target, metadata)
 */

export const chemicalCRUDService = {
  
  // ===================================================
  // 1. ADD CHEMICAL
  // ===================================================
  /**
   * Add or update chemical with merge logic
   * 
   * Business Rules:
   * - If same name + brand + batch exists: ADD quantities together (MERGE)
   * - If expiration dates differ: Display separately in DetailView (separate records)
   * - If expired: Add to expired_chemicals table
   * - Update UI immediately after database operation
   * - Log all actions in audit_logs
   * 
   * @param {Object} newChemical - Chemical data
   * @param {Function} updateUI - Callback to update UI (optional)
   * @returns {Object} Result with success, data, actionType
   */
  async addChemical(newChemical, updateUI) {
    console.log('🔄 [addChemical] Starting operation...');
    
    try {
      // STEP 1: Get current user for audit logging
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!user) throw new Error('User not authenticated');

      // Get user profile for detailed audit
      const { data: userProfile } = await supabase
        .from('users')
        .select('username, role')
        .eq('id', user.id)
        .single();

      console.log('👤 User:', userProfile?.username || user.email);

      // STEP 2: Validate input data
      if (!newChemical.name || !newChemical.batch_number) {
        throw new Error('Chemical name and batch number are required');
      }

      // STEP 3: Check if chemical with same name, brand, and batch exists
      const { data: existingChemicals, error: searchError } = await supabase
        .from('chemicals')
        .select('*')
        .eq('name', newChemical.name)
        .eq('brandname', newChemical.brandname || 'N/A')
        .eq('batch_number', newChemical.batch_number);

      if (searchError) throw searchError;

      console.log(`🔍 Found ${existingChemicals?.length || 0} existing chemicals with same name/brand/batch`);

      // STEP 4: Check if expired
      const today = new Date().toISOString().split('T')[0];
      const isExpired = newChemical.expiration_date && newChemical.expiration_date < today;

      console.log(`📅 Expiration check: ${isExpired ? 'EXPIRED' : 'VALID'}`);

      let result;
      let actionType;
      // let existingChemicalId = null; // Unused until expired_chemicals table exists

      // STEP 5: Merge or Create logic
      if (existingChemicals && existingChemicals.length > 0) {
        // ===== MERGE LOGIC =====
        // Chemical exists - add quantities together
        const existing = existingChemicals[0];
        // existingChemicalId = existing.id; // Unused until expired_chemicals table exists

        const currentQty = parseFloat(existing.current_quantity) || 0;
        const addQty = parseFloat(newChemical.current_quantity || newChemical.initial_quantity) || 0;
        const updatedQuantity = currentQty + addQty;

        const initialQty = parseFloat(existing.initial_quantity) || 0;
        const addInitialQty = parseFloat(newChemical.initial_quantity || newChemical.current_quantity) || 0;
        const updatedInitialQuantity = initialQty + addInitialQty;

        console.log(`➕ MERGE: ${currentQty} + ${addQty} = ${updatedQuantity}`);

        // Update existing chemical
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
        actionType = 'MERGED';

        console.log('✅ Chemical merged successfully');

        // Log audit for merge with uniform quick details
        // Format: "Action: Name • Serial: XX • Location: XXX • Quantity: XX • Exp: YYYY-MM-DD"
        const mergeQuickDetails = [
          `Merge Chemical: ${result.name}`,
          `Serial: ${result.batch_number}`,
          `Location: ${result.location}`,
          `Added: ${addQty}, New Total: ${updatedQuantity}`,
          result.expiration_date ? `Exp: ${result.expiration_date}` : 'No Expiration'
        ].join(' • ');

        await this._logAudit({
          user_id: user.id,
          action: 'UPDATE',
          target: 'chemical',
          metadata: {
            chemical_id: result.id,
            item_name: `${result.name} (${result.brandname})`,
            user_name: userProfile?.username || user.email,
            user_role: userProfile?.role || 'user',
            batch_number: result.batch_number,
            action_type: 'merge_quantities',
            quantity_added: addQty,
            previous_quantity: currentQty,
            new_total_quantity: updatedQuantity,
            is_expired: isExpired,
            quick_details: mergeQuickDetails
          }
        });

      } else {
        // ===== CREATE LOGIC =====
        // New chemical - insert
        console.log('🆕 Creating new chemical record');

        // Only include columns that exist in the current schema
        // Schema columns: name, batch_number, brandname, volume_per_unit, initial_quantity,
        // current_quantity, expiration_date, date_of_arrival, safety_class, location, ghs_symbols
        const allowedSafety = ['flammable', 'corrosive', 'reactive', 'toxic'];
        const safety = allowedSafety.includes(newChemical.safety_class)
          ? newChemical.safety_class
          : 'reactive';

        const chemicalData = {
          name: newChemical.name,
          batch_number: newChemical.batch_number,
          brandname: newChemical.brandname || 'N/A',
          volume_per_unit: parseFloat(newChemical.volume_per_unit || newChemical.unit_value) || 0,
          initial_quantity: parseFloat(newChemical.initial_quantity ?? newChemical.current_quantity ?? 0) || 0,
          current_quantity: parseFloat(newChemical.current_quantity ?? newChemical.initial_quantity ?? 0) || 0,
          date_of_arrival: newChemical.date_of_arrival,
          expiration_date: newChemical.expiration_date || null,
          safety_class: safety,
          location: newChemical.location || 'Unknown',
          ghs_symbols: Array.isArray(newChemical.ghs_symbols) ? newChemical.ghs_symbols : []
        };

        const { data: created, error: insertError } = await supabase
          .from('chemicals')
          .insert([chemicalData])
          .select()
          .single();

        if (insertError) throw insertError;

        result = created;
        actionType = 'CREATED';
        // existingChemicalId = created.id; // Unused until expired_chemicals table exists

        console.log('✅ New chemical created successfully');

        // Log audit for creation with uniform quick details
        // Format: "Action: Name • Serial: XX • Location: XXX • Quantity: XX • Exp: YYYY-MM-DD"
        const createQuickDetails = [
          `Add Chemical: ${result.name}`,
          `Serial: ${result.batch_number}`,
          `Location: ${result.location}`,
          `Quantity: ${result.current_quantity}`,
          result.expiration_date ? `Exp: ${result.expiration_date}` : 'No Expiration'
        ].join(' • ');

        await this._logAudit({
          user_id: user.id,
          action: 'INSERT',
          target: 'chemical',
          metadata: {
            chemical_id: result.id,
            item_name: `${result.name} (${result.brandname})`,
            user_name: userProfile?.username || user.email,
            user_role: userProfile?.role || 'user',
            batch_number: result.batch_number,
            action_type: 'new_chemical',
            quantity: result.current_quantity,
            expiration_date: result.expiration_date,
            is_expired: isExpired,
            quick_details: createQuickDetails
          }
        });
      }

      // STEP 6: Handle expired chemicals - add to expired_chemicals table (non-blocking)
      if (isExpired && result?.id) {
        try {
          const expiredQty = Math.max(0, parseInt(result.current_quantity, 10) || 0);
          if (expiredQty === 0) {
            console.log('ℹ️ Skipping expired_chemicals write: quantity is zero');
          } else {
            const { data: existingExpiredArr, error: selErr } = await supabase
              .from('expired_chemicals')
              .select('*')
              .eq('chemical_id', result.id)
              .limit(1);
            if (selErr) throw selErr;

            const existingExpired = Array.isArray(existingExpiredArr) && existingExpiredArr.length > 0
              ? existingExpiredArr[0]
              : null;

            if (existingExpired) {
              const newExpiredQty = (parseInt(existingExpired.quantity, 10) || 0) + expiredQty;
              const { error: updErr } = await supabase
                .from('expired_chemicals')
                .update({ quantity: newExpiredQty, updated_at: new Date().toISOString() })
                .eq('id', existingExpired.id);
              if (updErr) throw updErr;
            } else {
              const { error: insErr } = await supabase
                .from('expired_chemicals')
                .insert([{ chemical_id: result.id, expiration_date: result.expiration_date, quantity: expiredQty, created_at: new Date().toISOString(), updated_at: new Date().toISOString() }]);
              if (insErr) throw insErr;
            }
          }
        } catch (expErr) {
          console.warn('⚠️ expired_chemicals write failed (non-blocking):', expErr?.message || expErr);
        }
      }

      // STEP 7: Update UI immediately via callback
      if (updateUI && typeof updateUI === 'function') {
        console.log('🔄 Calling UI update callback');
        try {
          updateUI(result.id, result);
        } catch (uiError) {
          console.warn('⚠️ UI callback failed (non-critical):', uiError);
        }
      }

      console.log('✅ [addChemical] Operation completed successfully');

      return {
        success: true,
        data: result,
        actionType,
        isExpired,
        message: actionType === 'MERGED' 
          ? `Quantities merged. New total: ${result.current_quantity}`
          : `New chemical added: ${result.name}`
      };

    } catch (error) {
      console.error('❌ [addChemical] Error:', error);
      return {
        success: false,
        error: error.message,
        actionType: null
      };
    }
  },

  // ===================================================
  // 2. LOG USAGE
  // ===================================================
  /**
   * Log chemical usage with quantity reduction and opened tracking
   * 
   * Business Rules:
   * - IMMEDIATELY reduce current_quantity in chemicals table
   * - If remaining_amount > 0: Add/update in opened_chemicals table
   * - Track number_of_opened_bottles (increment if multiple uses)
   * - Handle multiple quantities used at once
   * - Update UI immediately after database operation
   * - Log in usage_logs and audit_logs
   * 
   * @param {String} chemicalId - Chemical UUID
   * @param {Object} usageData - Usage details
   * @param {Function} updateUI - Callback to update UI (optional)
   * @returns {Object} Result with success, updatedChemical, openedChemical
   */
  async logUsage(chemicalId, usageData, updateUI) {
    console.log('🔄 [logUsage] Starting operation...');
    console.log('📦 Usage data:', usageData);

    try {
      // STEP 1: Get current user
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!user) throw new Error('User not authenticated');

      const { data: userProfile } = await supabase
        .from('users')
        .select('username, role')
        .eq('id', user.id)
        .single();

      // STEP 2: Get current chemical data
      const { data: chemical, error: fetchError } = await supabase
        .from('chemicals')
        .select('*')
        .eq('id', chemicalId)
        .single();

      if (fetchError) throw fetchError;
      if (!chemical) throw new Error('Chemical not found');

      console.log(`📊 Current chemical: ${chemical.name}, Quantity: ${chemical.current_quantity}`);

      // STEP 3: Validate quantity
      const quantityUsed = parseFloat(usageData.quantity_used) || 0;
      const currentQty = parseFloat(chemical.current_quantity) || 0;

      if (quantityUsed <= 0) {
        throw new Error('Quantity used must be greater than 0');
      }

      if (currentQty < quantityUsed) {
        throw new Error(
          `Insufficient quantity. Available: ${currentQty}, Requested: ${quantityUsed}`
        );
      }

      // STEP 4: Calculate new quantity IMMEDIATELY
      const newQuantity = currentQty - quantityUsed;
      console.log(`➖ Reducing quantity: ${currentQty} - ${quantityUsed} = ${newQuantity}`);

      // STEP 5: Update chemical quantity in database
      const { data: updatedChemical, error: updateError } = await supabase
        .from('chemicals')
        .update({
          current_quantity: newQuantity,
          updated_at: new Date().toISOString()
        })
        .eq('id', chemicalId)
        .select()
        .single();

      if (updateError) throw updateError;

      console.log('✅ Chemical quantity updated in database');

      // STEP 6: Create usage log entry
      const { data: usageLog, error: logError } = await supabase
        .from('usage_logs')
        .insert([{
          user_id: user.id,
          item_type: 'chemical',
          item_id: chemicalId,
          used_quantity: quantityUsed,
          remaining_quantity: usageData.remaining_amount || 0,
          location: usageData.location || chemical.location,
          notes: usageData.notes || `Used ${quantityUsed} unit(s). ${usageData.remaining_amount > 0 ? `Remaining: ${usageData.remaining_amount}` : 'Fully consumed.'}`,
          created_at: new Date().toISOString()
        }])
        .select()
        .single();

      if (logError) throw logError;

      console.log('✅ Usage log created');

      // STEP 7: Handle opened chemicals tracking (non-blocking)
      let openedChemical = null;
      const remainingAmount = parseFloat(usageData.remaining_amount) || 0;
      const numberOfBottles = parseInt(usageData.number_of_opened_bottles) || 1;
      if (remainingAmount > 0) {
        try {
          console.log(`📂 Tracking opened chemical: ${remainingAmount} remaining, ${numberOfBottles} bottle(s)`);
          const { data: existingOpenedArr, error: selOpenErr } = await supabase
            .from('opened_chemicals')
            .select('*')
            .eq('chemical_id', chemicalId)
            .limit(1);
          if (selOpenErr) throw selOpenErr;

          const existingOpened = Array.isArray(existingOpenedArr) && existingOpenedArr.length > 0
            ? existingOpenedArr[0]
            : null;

          if (existingOpened) {
            const { data: updated, error: updateOpenedError } = await supabase
              .from('opened_chemicals')
              .update({
                remaining_amount: remainingAmount,
                number_of_opened_bottles: (existingOpened.number_of_opened_bottles || 0) + numberOfBottles,
                updated_at: new Date().toISOString()
              })
              .eq('id', existingOpened.id)
              .select()
              .single();

            if (updateOpenedError) throw updateOpenedError;
            openedChemical = updated;
            console.log(`✅ Updated opened_chemicals: ${updated.number_of_opened_bottles} total bottles`);
          } else {
            const { data: created, error: insertOpenedError } = await supabase
              .from('opened_chemicals')
              .insert([{ chemical_id: chemicalId, remaining_amount: remainingAmount, number_of_opened_bottles: numberOfBottles, date_opened: new Date().toISOString().split('T')[0], created_at: new Date().toISOString(), updated_at: new Date().toISOString() }])
              .select()
              .single();
            if (insertOpenedError) throw insertOpenedError;
            openedChemical = created;
            console.log('✅ Created new opened_chemicals record');
          }
        } catch (openErr) {
          console.warn('⚠️ opened_chemicals write failed (non-blocking):', openErr?.message || openErr);
        }
      }

      // STEP 8: Log audit with uniform quick details
      // Format: "Action: Name • Serial: XX • Quantity used: XX • Remaining: YY | Opened bottles: ZZ"
      const usageQuickDetails = [
        `Used Chemical: ${chemical.name}`,
        `Serial: ${chemical.batch_number}`,
        `Quantity used: ${quantityUsed}`,
        newQuantity === 0 ? 'Fully consumed' : `Remaining: ${newQuantity}`,
        remainingAmount > 0 ? `Opened bottles: ${numberOfBottles}` : null
      ].filter(Boolean).join(' • ');

      await this._logAudit({
        user_id: user.id,
        action: 'UPDATE',
        target: 'chemical_usage',
        metadata: {
          chemical_id: chemicalId,
          item_name: `${chemical.name} (${chemical.brandname})`,
          user_name: userProfile?.username || user.email,
          user_role: userProfile?.role || 'user',
          usage_log_id: usageLog.id,
          action_type: 'log_usage',
          quantity_used: quantityUsed,
          previous_quantity: currentQty,
          new_quantity: newQuantity,
          location: usageData.location || chemical.location,
          quick_details: usageQuickDetails
        }
      });

      // STEP 9: Update UI immediately via callback
      if (updateUI && typeof updateUI === 'function') {
        console.log('🔄 Calling UI update callback');
        try {
          updateUI(chemicalId, updatedChemical);
        } catch (uiError) {
          console.warn('⚠️ UI callback failed (non-critical):', uiError);
        }
      }

      console.log('✅ [logUsage] Operation completed successfully');

      return {
        success: true,
        updatedChemical,
        openedChemical,
        usageLog,
        hasRemaining: newQuantity > 0,
        message: `Usage logged. New quantity: ${newQuantity}`
      };

    } catch (error) {
      console.error('❌ [logUsage] Error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  },

  // ===================================================
  // 3. DELETE CHEMICAL
  // ===================================================
  /**
   * Delete chemical with CASCADE cleanup
   * 
   * Business Rules:
   * - Delete from chemicals table
   * - CASCADE automatically removes from opened_chemicals and expired_chemicals (FK constraint)
   * - Optionally clean up usage_logs references
   * - Update UI immediately after database operation
   * - Log deletion in audit_logs (only after successful deletion)
   * - Ensure no phantom data remains
   * 
   * @param {String} chemicalId - Chemical UUID
   * @param {Function} updateUI - Callback to update UI (optional)
   * @returns {Object} Result with success, deletedChemical
   */
  async deleteChemical(chemicalId, updateUI) {
    console.log('🔄 [deleteChemical] Starting operation...');

    try {
      // STEP 1: Get current user
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!user) throw new Error('User not authenticated');

      const { data: userProfile } = await supabase
        .from('users')
        .select('username, role')
        .eq('id', user.id)
        .single();

      // STEP 2: Get chemical data BEFORE deletion (for audit and UI)
      const { data: chemical, error: fetchError } = await supabase
        .from('chemicals')
        .select('*')
        .eq('id', chemicalId)
        .single();

      if (fetchError) throw fetchError;
      if (!chemical) throw new Error('Chemical not found');

      console.log(`🗑️ Deleting chemical: ${chemical.name} (${chemical.brandname})`);

      // STEP 3: Delete chemical from database
      // NOTE: CASCADE constraint will automatically delete from:
      // - opened_chemicals (chemical_id FK with ON DELETE CASCADE)
      // - expired_chemicals (chemical_id FK with ON DELETE CASCADE)
      const { error: deleteError } = await supabase
        .from('chemicals')
        .delete()
        .eq('id', chemicalId);

      if (deleteError) {
        throw new Error(`Failed to delete chemical: ${deleteError.message}`);
      }

      console.log('✅ Chemical deleted from database (CASCADE cleanup automatic)');

      // STEP 4: Optional - Clean up usage_logs references
      // (usage_logs doesn't have FK constraint, so manual cleanup)
      try {
        const { error: usageLogError } = await supabase
          .from('usage_logs')
          .delete()
          .eq('item_type', 'chemical')
          .eq('item_id', chemicalId);

        if (usageLogError) {
          console.warn('⚠️ Usage logs cleanup warning:', usageLogError.message);
        } else {
          console.log('✅ Usage logs cleaned up');
        }
      } catch (cleanupError) {
        console.warn('⚠️ Usage logs cleanup failed (non-critical):', cleanupError);
      }

      // STEP 5: Log audit with uniform quick details (only after successful deletion)
      // Format: "Action: Name • Serial: XX • Location: XXX • Reason (optional)"
      const deleteQuickDetails = [
        `Delete Chemical: ${chemical.name}`,
        `Serial: ${chemical.batch_number}`,
        `Location: ${chemical.location}`,
        `Quantity at deletion: ${chemical.current_quantity}`
      ].join(' • ');

      await this._logAudit({
        user_id: user.id,
        action: 'DELETE',
        target: 'chemical',
        metadata: {
          chemical_id: chemicalId,
          item_name: `${chemical.name} (${chemical.brandname})`,
          user_name: userProfile?.username || user.email,
          user_role: userProfile?.role || 'user',
          batch_number: chemical.batch_number,
          action_type: 'delete_chemical',
          quantity_at_deletion: chemical.current_quantity,
          expiration_date: chemical.expiration_date,
          location: chemical.location,
          safety_class: chemical.safety_class,
          cascade_cleanup: ['opened_chemicals', 'expired_chemicals'],
          quick_details: deleteQuickDetails
        }
      });

      // STEP 6: Update UI immediately via callback
      if (updateUI && typeof updateUI === 'function') {
        console.log('🔄 Calling UI update callback');
        try {
          updateUI(chemicalId, chemical);
        } catch (uiError) {
          console.warn('⚠️ UI callback failed (non-critical):', uiError);
        }
      }

      console.log('✅ [deleteChemical] Operation completed successfully');

      return {
        success: true,
        deletedChemical: chemical,
        message: `Chemical "${chemical.name}" deleted successfully`
      };

    } catch (error) {
      console.error('❌ [deleteChemical] Error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  },

  // ===================================================
  // 4. UPDATE CHEMICAL
  // ===================================================
  /**
   * Update chemical fields
   * 
   * Business Rules:
   * - Update specified fields only
   * - Handle quantity adjustments safely (must not exceed constraints)
   * - Update related opened_chemicals or expired_chemicals if necessary
   * - Update UI immediately after database operation
   * - Log update in audit_logs
   * 
   * @param {String} chemicalId - Chemical UUID
   * @param {Object} updatedFields - Fields to update
   * @param {Function} updateUI - Callback to update UI (optional)
   * @returns {Object} Result with success, updatedChemical
   */
  async updateChemical(chemicalId, updatedFields, updateUI) {
    console.log('🔄 [updateChemical] Starting operation...');
    console.log('📝 Fields to update:', updatedFields);

    try {
      // STEP 1: Get current user
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!user) throw new Error('User not authenticated');

      const { data: userProfile } = await supabase
        .from('users')
        .select('username, role')
        .eq('id', user.id)
        .single();

      // STEP 2: Get current chemical data
      const { data: chemical, error: fetchError } = await supabase
        .from('chemicals')
        .select('*')
        .eq('id', chemicalId)
        .single();

      if (fetchError) throw fetchError;
      if (!chemical) throw new Error('Chemical not found');

      console.log(`📊 Current chemical: ${chemical.name}`);

      // STEP 3: Validate quantity constraints
      if (updatedFields.current_quantity !== undefined) {
        const newCurrentQty = parseInt(updatedFields.current_quantity);
        const initialQty = parseInt(updatedFields.initial_quantity || chemical.initial_quantity);

        if (newCurrentQty < 0) {
          throw new Error('Current quantity cannot be negative');
        }

        if (newCurrentQty > initialQty) {
          throw new Error(`Current quantity (${newCurrentQty}) cannot exceed initial quantity (${initialQty})`);
        }
      }

      // STEP 4: Prepare update data
      const updateData = {
        ...updatedFields,
        updated_at: new Date().toISOString()
      };

      // STEP 5: Update chemical in database
      const { data: updatedChemical, error: updateError } = await supabase
        .from('chemicals')
        .update(updateData)
        .eq('id', chemicalId)
        .select()
        .single();

      if (updateError) throw updateError;

      console.log('✅ Chemical updated in database');

      // STEP 6: Handle expired_chemicals update if expiration_date changed
      if (updatedFields.expiration_date) {
        const today = new Date().toISOString().split('T')[0];
        const isNowExpired = updatedFields.expiration_date < today;

        const { data: existingExpired } = await supabase
          .from('expired_chemicals')
          .select('*')
          .eq('chemical_id', chemicalId)
          .single();

        if (isNowExpired && !existingExpired) {
          // Add to expired_chemicals
          await supabase
            .from('expired_chemicals')
            .insert([{
              chemical_id: chemicalId,
              expiration_date: updatedFields.expiration_date,
              quantity: updatedChemical.current_quantity,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString()
            }]);

          console.log('📝 Added to expired_chemicals table');
        } else if (!isNowExpired && existingExpired) {
          // Remove from expired_chemicals
          await supabase
            .from('expired_chemicals')
            .delete()
            .eq('id', existingExpired.id);

          console.log('📝 Removed from expired_chemicals table');
        } else if (isNowExpired && existingExpired) {
          // Update expired_chemicals
          await supabase
            .from('expired_chemicals')
            .update({
              expiration_date: updatedFields.expiration_date,
              quantity: updatedChemical.current_quantity,
              updated_at: new Date().toISOString()
            })
            .eq('id', existingExpired.id);

          console.log('📝 Updated expired_chemicals record');
        }
      }

      // STEP 7: Log audit with uniform quick details
      // Format: "Action: Name • Serial: XX • Updated fields: field1: value1, field2: value2"
      const updatedFieldsList = Object.keys(updatedFields)
        .filter(key => key !== 'updated_at') // Exclude timestamp from display
        .map(key => `${key}: ${updatedFields[key]}`)
        .join(', ');

      const updateQuickDetails = [
        `Update Chemical: ${updatedChemical.name}`,
        `Serial: ${updatedChemical.batch_number}`,
        `Location: ${updatedChemical.location}`,
        `Updated: ${updatedFieldsList}`
      ].join(' • ');

      await this._logAudit({
        user_id: user.id,
        action: 'UPDATE',
        target: 'chemical',
        metadata: {
          chemical_id: chemicalId,
          item_name: `${updatedChemical.name} (${updatedChemical.brandname})`,
          user_name: userProfile?.username || user.email,
          user_role: userProfile?.role || 'user',
          action_type: 'update_chemical',
          fields_updated: Object.keys(updatedFields),
          previous_values: Object.keys(updatedFields).reduce((acc, key) => {
            acc[key] = chemical[key];
            return acc;
          }, {}),
          new_values: updatedFields,
          quick_details: updateQuickDetails
        }
      });

      // STEP 8: Update UI immediately via callback
      if (updateUI && typeof updateUI === 'function') {
        console.log('🔄 Calling UI update callback');
        try {
          updateUI(chemicalId, updatedChemical);
        } catch (uiError) {
          console.warn('⚠️ UI callback failed (non-critical):', uiError);
        }
      }

      console.log('✅ [updateChemical] Operation completed successfully');

      return {
        success: true,
        updatedChemical,
        message: `Chemical "${updatedChemical.name}" updated successfully`
      };

    } catch (error) {
      console.error('❌ [updateChemical] Error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  },

  // ===================================================
  // 5. GET CHEMICALS (with related data)
  // ===================================================
  /**
   * Fetch all chemicals with opened and expired data
   * 
   * @returns {Array} Chemicals with joined opened_chemicals and expired_chemicals
   */
  async getChemicals() {
    console.log('🔄 [getChemicals] Fetching all chemicals...');

    try {
      // Try joined select (if related tables exist); fallback to base select if not
      let { data, error } = await supabase
        .from('chemicals')
        .select(`
          *,
          opened_chemicals (*),
          expired_chemicals (*)
        `)
        .order('name', { ascending: true })
        .order('expiration_date', { ascending: true });

      if (error) {
        console.warn('ℹ️ Join select failed, falling back to base select:', error.message);
        const fallback = await supabase
          .from('chemicals')
          .select('*')
          .order('name', { ascending: true })
          .order('expiration_date', { ascending: true });
        data = fallback.data;
        error = fallback.error;
        if (error) throw error;
      }

      console.log(`✅ Fetched ${data?.length || 0} chemicals`);
      return data || [];

    } catch (error) {
      console.error('❌ [getChemicals] Error:', error);
      throw error;
    }
  },

  // ===================================================
  // 6. GET EXPIRED CHEMICALS
  // ===================================================
  /**
   * Fetch all expired chemicals
   * 
   * @returns {Array} Expired chemicals with chemical details
   */
  async getExpiredChemicals() {
    console.log('⚠️ [getExpiredChemicals] Table not available yet, returning chemicals with past expiration dates');
    try {
      const today = new Date().toISOString().split('T')[0];
      const { data, error } = await supabase
        .from('chemicals')
        .select('*')
        .lt('expiration_date', today)
        .order('expiration_date', { ascending: true });
      if (error) throw error;
      console.log(`✅ Fetched ${data?.length || 0} expired chemicals`);
      return data || [];
    } catch (error) {
      console.error('❌ [getExpiredChemicals] Error:', error);
      throw error;
    }
  },

  // ===================================================
  // 7. GET OPENED CHEMICALS
  // ===================================================
  /**
   * Fetch all opened chemicals
   * 
   * @returns {Array} Opened chemicals with chemical details
   */
  async getOpenedChemicals() {
    console.log('⚠️ [getOpenedChemicals] Table not available yet, returning chemicals with quantity < initial');
    try {
      // Supabase cannot compare two columns directly in a filter; fetch and filter client-side
      const { data, error } = await supabase
        .from('chemicals')
        .select('id,name,batch_number,brandname,current_quantity,initial_quantity,location,updated_at')
        .order('updated_at', { ascending: false });

      if (error) throw error;

      const opened = (data || []).filter(c => Number(c.current_quantity) < Number(c.initial_quantity));
      console.log(`✅ Fetched ${opened.length} opened chemicals`);
      return opened;
    } catch (error) {
      console.error('❌ [getOpenedChemicals] Error:', error);
      throw error;
    }
  },

  // ===================================================
  // 8. GET LOW STOCK CHEMICALS
  // ===================================================
  /**
   * Fetch chemicals below their stock threshold
   * 
   * @returns {Array} Low stock chemicals
   */
  async getLowStockChemicals() {
    console.log('🔄 [getLowStockChemicals] Fetching...');
    try {
      // Supabase doesn't support column-to-column comparison directly in filters.
      // Fetch and filter client-side to avoid query errors.
      const { data, error } = await supabase
        .from('chemicals')
        .select('id,name,batch_number,brandname,current_quantity,low_stock_threshold,location,expiration_date')
        .order('current_quantity', { ascending: true });

      if (error) throw error;

      const filtered = (data || []).filter(
        (c) => Number(c.current_quantity) <= Number(c.low_stock_threshold)
      );

      console.log(`✅ Fetched ${filtered.length} low stock chemicals`);
      return filtered;

    } catch (error) {
      console.error('❌ [getLowStockChemicals] Error:', error);
      throw error;
    }
  },

  // ===================================================
  // INTERNAL HELPER: Audit Logging
  // ===================================================
  /**
   * Log audit action
   * Internal helper - does not throw errors
   * 
   * @param {Object} auditData - Audit log data
   */
  async _logAudit(auditData) {
    try {
      const { error } = await supabase
        .from('audit_logs')
        .insert([{
          user_id: auditData.user_id,
          action: auditData.action,
          target: auditData.target,
          metadata: {
            ...auditData.metadata,
            timestamp: new Date().toISOString()
          },
          created_at: new Date().toISOString()
        }]);

      if (error) {
        console.warn('⚠️ Audit log warning:', error.message);
      } else {
        console.log('✅ Audit log created');
      }
    } catch (error) {
      console.warn('⚠️ Audit logging failed (non-critical):', error.message);
      // Never throw - audit logging should not break main operations
    }
  }
};

export default chemicalCRUDService;
