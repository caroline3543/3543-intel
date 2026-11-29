// Pure policy foundation. Not wired into legacy authentication.
export const PERMISSIONS = Object.freeze([
 'players.view','players.edit','foundry.manage','canyon.manage',
 'prompt.edit','membership.manage','settings.manage','organisers.manage'
]);
export function can(account, permission, alliance) {
 if (!account || account.active !== true || typeof account.id !== 'string' || !account.id.trim() || !PERMISSIONS.includes(permission)) return false;
 if (account.role === 'owner') return true;
 if (account.role !== 'organiser' && account.role !== 'viewer') return false;
 if (account.role === 'viewer' && permission !== 'players.view') return false;
 if (permission === 'organisers.manage') return false;
 if (!Array.isArray(account.permissions) || !account.permissions.includes(permission)) return false;
 if (alliance !== undefined) return typeof alliance === 'string' && Array.isArray(account.alliances) && account.alliances.includes(alliance);
 return true;
}
