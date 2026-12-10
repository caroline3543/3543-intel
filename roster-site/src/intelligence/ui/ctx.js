import {createContext,useContext} from 'react';
export const IntelContext=createContext(null);
export const useIntel=()=>useContext(IntelContext);
