// Example usage of the chemicalService API
// This file demonstrates how to use the chemical inventory system

import { chemicalService } from './chemicals';

/* ============================================
   EXAMPLE 1: Adding a New Chemical
   ============================================ */

async function exampleAddNewChemical() {
  const newChemical = {
    name: 'Sulfuric Acid',
    brandname: 'Fisher Scientific',
    batch_number: 'BATCH-2024-001',
    volume_per_unit: 1000, // 1000 mL per bottle
    current_quantity: 5, // 5 bottles
    initial_quantity: 5,
    expiration_date: '2025-12-31',
    date_of_arrival: '2024-11-01',
    safety_class: 'corrosive',
    location: 'Cabinet A1',
    ghs_symbols: ['GHS05', 'GHS07']
  };

  try {
    const result = await chemicalService.addChemical(newChemical);
    console.log('Chemical added:', result);
    // Result includes:
    // - success: true
    // - data: the created/updated chemical
    // - isExpired: boolean
    // - actionType: 'INSERT' or 'UPDATE'
  } catch (error) {
    console.error('Error:', error.message);
  }
}

/* ============================================
   EXAMPLE 2: Adding to Existing Chemical
   Same name, brand, and batch = quantities added
   ============================================ */

async function exampleAddToExisting() {
  const additionalStock = {
    name: 'Sulfuric Acid',
    brandname: 'Fisher Scientific',
    batch_number: 'BATCH-2024-001', // Same batch
    volume_per_unit: 1000,
    current_quantity: 3, // Adding 3 more bottles
    expiration_date: '2025-12-31',
    date_of_arrival: '2024-11-15',
    safety_class: 'corrosive',
    location: 'Cabinet A1',
    ghs_symbols: ['GHS05', 'GHS07']
  };

  try {
    const result = await chemicalService.addChemical(additionalStock);
    console.log('Quantity updated:', result);
    // Now total quantity = 5 + 3 = 8 bottles
    // actionType will be 'UPDATE'
  } catch (error) {
    console.error('Error:', error.message);
  }
}

/* ============================================
   EXAMPLE 3: Different Expiration = Separate Entry
   ============================================ */

async function exampleDifferentExpiration() {
  const newBatch = {
    name: 'Sulfuric Acid',
    brandname: 'Fisher Scientific',
    batch_number: 'BATCH-2025-002', // Different batch
    volume_per_unit: 1000,
    current_quantity: 4,
    expiration_date: '2026-06-30', // Different expiration
    date_of_arrival: '2025-01-10',
    safety_class: 'corrosive',
    location: 'Cabinet A1',
    ghs_symbols: ['GHS05', 'GHS07']
  };

  try {
    const result = await chemicalService.addChemical(newBatch);
    console.log('New batch added separately:', result);
    // This creates a new entry because batch_number differs
    // Both batches will appear separately in DetailView
  } catch (error) {
    console.error('Error:', error.message);
  }
}

/* ============================================
   EXAMPLE 4: Adding Expired Chemical
   ============================================ */

async function exampleExpiredChemical() {
  const expiredChemical = {
    name: 'Acetone',
    brandname: 'Sigma-Aldrich',
    batch_number: 'BATCH-2020-001',
    volume_per_unit: 500,
    current_quantity: 2,
    expiration_date: '2023-06-30', // Already expired
    date_of_arrival: '2020-05-15',
    safety_class: 'flammable',
    location: 'Cabinet B2',
    ghs_symbols: ['GHS02', 'GHS07']
  };

  try {
    const result = await chemicalService.addChemical(expiredChemical);
    console.log('Expired chemical added:', result);
    // result.isExpired = true
    // Will appear in ExpiredChemicals list automatically
  } catch (error) {
    console.error('Error:', error.message);
  }
}

/* ============================================
   EXAMPLE 5: Logging Chemical Usage
   ============================================ */

async function exampleLogUsage() {
  const usageData = {
    chemical_id: 'chemical-uuid-here',
    quantity_used: 2, // Used 2 bottles completely
    remaining_quantity: 0, // No remaining in opened bottle
    location: 'Lab Room 101',
    notes: 'Used for pH adjustment experiment',
    bottles_opened: 2 // Tracking number of bottles opened
  };

  try {
    const result = await chemicalService.logUsage(usageData);
    console.log('Usage logged:', result);
    // Result includes:
    // - updatedChemical: with reduced quantity
    // - usageLog: the created log entry
    // - hasRemaining: false (no partially used bottles)
    // - bottlesOpened: 2
  } catch (error) {
    console.error('Error:', error.message);
  }
}

/* ============================================
   EXAMPLE 6: Partial Usage with Remaining
   This adds to OpenedChemicals
   ============================================ */

async function examplePartialUsage() {
  const partialUsage = {
    chemical_id: 'chemical-uuid-here',
    quantity_used: 1, // Used 1 bottle
    remaining_quantity: 250, // 250 mL remaining in opened bottle
    location: 'Lab Room 102',
    notes: 'Opened one bottle, 250 mL remaining',
    bottles_opened: 1
  };

  try {
    const result = await chemicalService.logUsage(partialUsage);
    console.log('Partial usage logged:', result);
    // result.hasRemaining = true
    // This bottle now appears in OpenedChemicals list
    // with 250 mL remaining tracked
  } catch (error) {
    console.error('Error:', error.message);
  }
}

/* ============================================
   EXAMPLE 7: Multiple Bottles Opened
   ============================================ */

async function exampleMultipleBottles() {
  const multipleUsage = {
    chemical_id: 'chemical-uuid-here',
    quantity_used: 3.5, // Used 3.5 bottles total
    remaining_quantity: 500, // 500 mL remaining from last bottle
    location: 'Lab Room 103',
    notes: 'Large experiment requiring multiple bottles',
    bottles_opened: 4 // Opened 4 bottles (3 fully used, 1 partial)
  };

  try {
    const result = await chemicalService.logUsage(multipleUsage);
    console.log('Multiple bottles usage:', result);
    // Tracks 4 opened bottles
    // 500 mL remaining from the 4th bottle
    // Quantity reduced by 3.5
  } catch (error) {
    console.error('Error:', error.message);
  }
}

/* ============================================
   EXAMPLE 8: Deleting a Chemical (Basic)
   ============================================ */

async function exampleDeleteChemical() {
  const chemicalId = 'chemical-uuid-to-delete';

  try {
    const result = await chemicalService.deleteChemical(chemicalId);
    
    if (result.success) {
      console.log('Chemical deleted:', result.message);
      console.log('Deleted data:', result.deletedChemical);
      console.log('Cleanup status:', result.cleanupPerformed);
      // cleanupPerformed shows:
      // - database: true (main deletion)
      // - usageLogs: true (OpenedChemicals cleaned)
      // - auditLog: true (deletion logged)
    } else {
      console.error('Deletion failed:', result.error);
    }
  } catch (error) {
    console.error('Error:', error.message);
  }
}

/* ============================================
   EXAMPLE 8b: Deleting with UI Update Callback
   ============================================ */

async function exampleDeleteWithUIUpdate() {
  const chemicalId = 'chemical-uuid-to-delete';

  try {
    const result = await chemicalService.deleteChemical(chemicalId, {
      updateUI: (id, deletedData) => {
        console.log(`Removing ${deletedData.name} from all UI modules...`);
        
        // Update DetailView
        // setChemicals(prev => prev.filter(c => c.id !== id));
        
        // Update ExpiredChemicals if present
        // setExpiredChemicals(prev => prev.filter(c => c.id !== id));
        
        // Update OpenedChemicals if present
        // setOpenedChemicals(prev => prev.filter(c => c.id !== id));
        
        console.log('UI updated successfully');
      }
    });
    
    if (result.success) {
      console.log('Deletion complete:', result.message);
    }
  } catch (error) {
    console.error('Error:', error.message);
  }
}


/* ============================================
   EXAMPLE 9: Fetching Chemicals
   ============================================ */

async function exampleFetchChemicals() {
  try {
    // Get all chemicals (sorted by name, then expiration)
    const allChemicals = await chemicalService.getChemicals();
    console.log('All chemicals:', allChemicals);

    // Get only expired chemicals
    const expired = await chemicalService.getExpiredChemicals();
    console.log('Expired chemicals:', expired);

    // Get opened (partially used) chemicals
    const opened = await chemicalService.getOpenedChemicals();
    console.log('Opened chemicals:', opened);
    // Opened chemicals include:
    // - total_remaining: sum of all remaining amounts
    // - bottles_opened: count of opened bottles
    // - last_opened: most recent opening date
  } catch (error) {
    console.error('Error:', error.message);
  }
}

/* ============================================
   EXAMPLE 10: Complete Workflow
   ============================================ */

async function exampleCompleteWorkflow() {
  try {
    // 1. Add a new chemical
    const newChem = await chemicalService.addChemical({
      name: 'Ethanol',
      brandname: 'Merck',
      batch_number: 'ETH-2024-100',
      volume_per_unit: 1000,
      current_quantity: 10,
      expiration_date: '2026-12-31',
      date_of_arrival: '2024-11-01',
      safety_class: 'flammable',
      location: 'Cabinet C3',
      ghs_symbols: ['GHS02']
    });
    console.log('Step 1 - Added:', newChem.data.name);

    // 2. Use some of it (partial usage)
    await chemicalService.logUsage({
      chemical_id: newChem.data.id,
      quantity_used: 2,
      remaining_quantity: 300,
      location: 'Lab 101',
      notes: 'First usage - partial bottle',
      bottles_opened: 1
    });
    console.log('Step 2 - Used 2 units, 300mL remaining');

    // 3. Use more (complete bottles)
    await chemicalService.logUsage({
      chemical_id: newChem.data.id,
      quantity_used: 3,
      remaining_quantity: 0,
      location: 'Lab 102',
      notes: 'Second usage - complete bottles',
      bottles_opened: 3
    });
    console.log('Step 3 - Used 3 more units completely');

    // 4. Check current state
    const current = await chemicalService.getChemicals();
    const ourChem = current.find(c => c.id === newChem.data.id);
    console.log('Step 4 - Current quantity:', ourChem.current_quantity);
    // Should be: 10 - 2 - 3 = 5 units remaining

    // 5. Check opened chemicals
    const opened = await chemicalService.getOpenedChemicals();
    const ourOpened = opened.find(o => o.id === newChem.data.id);
    console.log('Step 5 - Opened bottles:', ourOpened?.bottles_opened);
    console.log('Step 5 - Total remaining:', ourOpened?.total_remaining);
    // Should show: 4 bottles opened, 300mL total remaining

    // 6. Add more stock (same batch)
    const moreStock = await chemicalService.addChemical({
      name: 'Ethanol',
      brandname: 'Merck',
      batch_number: 'ETH-2024-100', // Same batch
      volume_per_unit: 1000,
      current_quantity: 5, // Adding 5 more
      expiration_date: '2026-12-31',
      date_of_arrival: '2024-11-15',
      safety_class: 'flammable',
      location: 'Cabinet C3',
      ghs_symbols: ['GHS02']
    });
    console.log('Step 6 - Added more stock');
    console.log('Step 6 - New total:', moreStock.data.current_quantity);
    // Should be: 5 + 5 = 10 units

    console.log('Workflow completed successfully!');
  } catch (error) {
    console.error('Workflow error:', error.message);
  }
}

/* ============================================
   EXPORT EXAMPLES
   ============================================ */

export {
  exampleAddNewChemical,
  exampleAddToExisting,
  exampleDifferentExpiration,
  exampleExpiredChemical,
  exampleLogUsage,
  examplePartialUsage,
  exampleMultipleBottles,
  exampleDeleteChemical,
  exampleDeleteWithUIUpdate,
  exampleFetchChemicals,
  exampleCompleteWorkflow
};
