import {createContext,useContext} from 'react';
// The shared application keeps its existing keys. Device-only states and
// preview fixtures always use distinct prefixes, even for the same alliance.
export const LocalStateScope=createContext('');
export const useLocalScope=()=>useContext(LocalStateScope);
