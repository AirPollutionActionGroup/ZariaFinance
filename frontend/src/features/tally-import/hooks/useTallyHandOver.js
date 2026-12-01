import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

/**
 * Rows Tally Import handed to a note import page ({ fileName, rows }), or null.
 * Taken once, then cleared from the history entry so a reload starts empty
 * instead of checking the same rows again.
 */
export function useTallyHandOver() {
  const location = useLocation();
  const navigate = useNavigate();
  const [handOver] = useState(() => location.state?.tallyImport || null);
  useEffect(() => {
    if (location.state?.tallyImport) navigate(location.pathname, { replace: true, state: null });
  }, [location.pathname, location.state, navigate]);
  return handOver;
}
