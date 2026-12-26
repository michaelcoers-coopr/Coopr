// Transitional adapter for previously saved rounds and voice/terrain clients.
import { PRACTICE_POLICY } from '@coopr/engine';
export const useActiveAdvicePolicy = () => PRACTICE_POLICY;
export const activeAdvicePolicy = useActiveAdvicePolicy;
