import React from 'react';
import DynamicList from './DynamicList';

/**
 * Expired Chemicals view using dynamic list component
 * The filtering logic is passed as a function to DynamicList
 */
const ExpiredChemicals = ({ setSelectedItem, setCurrentView, userRole }) => {
  
  // Define the filter condition for expired chemicals
  const expiredFilter = (query) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    // Filter chemicals where expiration_date is before today
    return query
      .not('expiration_date', 'is', null)
      .lt('expiration_date', today.toISOString());
  };

  return (
    <DynamicList
      tableName="chemicals"
      filterCondition={expiredFilter}
      setSelectedItem={setSelectedItem}
      setCurrentView={setCurrentView}
      userRole={userRole}
    />
  );
};

export default ExpiredChemicals;