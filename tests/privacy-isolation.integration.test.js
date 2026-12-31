import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';

function parseLocalEnv(source) {
  const values = {};
  for (const line of source.split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match || line.trim().startsWith('#')) continue;
    let value = match[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    values[match[1]] = value;
  }
  return values;
}

let localValues = {}, appValues = {};
try { localValues = parseLocalEnv(await readFile(new URL('../.env.test.local', import.meta.url), 'utf8')); } catch {}
try { appValues = parseLocalEnv(await readFile(new URL('../.env.local', import.meta.url), 'utf8')); } catch {}
const configured = name => process.env[name] || localValues[name];
const config={
  url:configured('IMPERIUM_TEST_SUPABASE_URL') || appValues.VITE_SUPABASE_URL,
  key:configured('IMPERIUM_TEST_SUPABASE_PUBLISHABLE_KEY') || appValues.VITE_SUPABASE_PUBLISHABLE_KEY,
  emailA:configured('IMPERIUM_TEST_USER_A_EMAIL'),
  passwordA:configured('IMPERIUM_TEST_USER_A_PASSWORD'),
  emailB:configured('IMPERIUM_TEST_USER_B_EMAIL'),
  passwordB:configured('IMPERIUM_TEST_USER_B_PASSWORD'),
};
const ready=Object.values(config).every(Boolean);

test('direct Supabase requests enforce account isolation for workspace and research CRUD', { skip:!ready && 'Create .env.test.local with the four disposable test-account email/password values; project URL and publishable key are read from .env.local.' }, async () => {
  const client=()=>createClient(config.url,config.key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
  const accountA=client(),accountB=client();
  const {data:authA,error:errorA}=await accountA.auth.signInWithPassword({email:config.emailA,password:config.passwordA});
  assert.ifError(errorA);
  const {data:authB,error:errorB}=await accountB.auth.signInWithPassword({email:config.emailB,password:config.passwordB});
  assert.ifError(errorB);
  const userA=authA.user.id,userB=authB.user.id;
  assert.notEqual(userA,userB,'The two test logins must resolve to different Supabase UUIDs.');
  const token=randomUUID(),recordA=`privacy-test-${token}-a`,recordB=`privacy-test-${token}-b`,forged=`privacy-test-${token}-forged`;
  let originalWorkspace=null;
  try {
    const ownWorkspace=await accountB.from('imperium_workspaces').select('user_id,workspace,updated_at').eq('user_id',userB).maybeSingle();
    assert.ifError(ownWorkspace.error);
    assert.ok(ownWorkspace.data,'Sign in to both test accounts in IMPERIUM first so each has a workspace row.');
    originalWorkspace=ownWorkspace.data;

    // Exercise the newly added account-backed Forge workspace field against the
    // same parent row protected by workspace RLS. The disposable B row is
    // restored byte-for-byte in finally below.
    const forgeProbe=`forge-isolation-${token}`;
    const forgeWorkspace={...originalWorkspace.workspace,forge:{...(originalWorkspace.workspace?.forge||{}),probe:forgeProbe}};
    const saveForgeProbe=await accountB.from('imperium_workspaces').update({workspace:forgeWorkspace}).eq('user_id',userB).select('workspace').maybeSingle();
    assert.ifError(saveForgeProbe.error);
    assert.equal(saveForgeProbe.data?.workspace?.forge?.probe,forgeProbe,'Account B must be able to save its own Forge data in its private workspace.');
    const afterFreshWrite=await accountB.from('imperium_workspaces').select('workspace,updated_at').eq('user_id',userB).maybeSingle();
    assert.ifError(afterFreshWrite.error);
    const freshRevision=new Date(Math.max(Date.now(),Date.parse(afterFreshWrite.data.updated_at)+1)).toISOString();
    const objectiveProbe = {
      pillars: [{ id: `objective-pillar-${token}`, name: 'Disposable pillar', short: 'Probe', icon: 'target', motto: '', description: '', goalIds: [`objective-goal-${token}`] }],
      goals: { [`objective-goal-${token}`]: { title: 'Disposable goal', current: 2, target: 5, unit: 'sessions', deadline: '', pillarId: `objective-pillar-${token}` } },
      financialTrackers: [{ id: `objective-financial-${token}`, title: 'Disposable reserve', unit: 'CAD', current: 12, target: 50, source: 'manual' }],
      unassignedGoalIds: [],
    };
    const freshWorkspace={...afterFreshWrite.data.workspace,...objectiveProbe,personalCode:[...(afterFreshWrite.data.workspace?.personalCode||[]),{id:`save-probe-${token}`,quote:'disposable persistence probe'}]};
    const freshSave=await accountB.from('imperium_workspaces').update({workspace:freshWorkspace,updated_at:freshRevision}).eq('user_id',userB).eq('updated_at',afterFreshWrite.data.updated_at).select('updated_at').maybeSingle();
    assert.ifError(freshSave.error);
    assert.ok(freshSave.data?.updated_at,'The current workspace revision must save through compare-and-swap.');
    const staleSave=await accountB.from('imperium_workspaces').update({workspace:{...freshWorkspace,forge:{probe:`stale-${token}`}},updated_at:new Date(Date.now()+2000).toISOString()}).eq('user_id',userB).eq('updated_at',afterFreshWrite.data.updated_at).select('updated_at').maybeSingle();
    assert.ifError(staleSave.error);
    assert.equal(staleSave.data,null,'A stale tab revision must not overwrite a newer workspace save.');
    const afterStale=await accountB.from('imperium_workspaces').select('workspace').eq('user_id',userB).maybeSingle();
    assert.ifError(afterStale.error);
    assert.equal(afterStale.data?.workspace?.personalCode?.some(item=>item.id===`save-probe-${token}`),true,'The winning current update must remain after the stale update is rejected.');
    assert.deepEqual(afterStale.data?.workspace?.pillars, objectiveProbe.pillars,'Personal pillar structure must persist in the authenticated workspace.');
    assert.deepEqual(afterStale.data?.workspace?.goals, objectiveProbe.goals,'Goal values must persist in the authenticated workspace.');
    assert.deepEqual(afterStale.data?.workspace?.financialTrackers, objectiveProbe.financialTrackers,'Financial tracker definitions must persist in the authenticated workspace.');
    assert.deepEqual(afterStale.data?.workspace?.unassignedGoalIds, objectiveProbe.unassignedGoalIds,'Unassigned goal order must persist in the authenticated workspace.');
    const readForgeOwn=await accountB.from('imperium_workspaces').select('workspace').eq('user_id',userB).maybeSingle();
    assert.ifError(readForgeOwn.error);
    assert.equal(readForgeOwn.data?.workspace?.forge?.probe,forgeProbe,'Account B must read its own Forge data.');

    const ownA=await accountA.from('imperium_research').insert({user_id:userA,record_id:recordA,record:{probe:token,owner:'A'}});
    assert.ifError(ownA.error);
    const ownB=await accountB.from('imperium_research').insert({user_id:userB,record_id:recordB,record:{probe:token,owner:'B'}});
    assert.ifError(ownB.error);

    const readOwn=await accountA.from('imperium_research').select('record').eq('user_id',userA).eq('record_id',recordA).maybeSingle();
    assert.ifError(readOwn.error);
    assert.deepEqual(readOwn.data?.record,{probe:token,owner:'A'});
    const currentResearch={...readOwn.data.record,revision:'current'};
    const currentResearchWrite=await accountA.from('imperium_research').update({record:currentResearch}).eq('user_id',userA).eq('record_id',recordA).filter('record','eq',JSON.stringify(readOwn.data.record)).select('record_id').maybeSingle();
    assert.ifError(currentResearchWrite.error);
    assert.equal(currentResearchWrite.data?.record_id,recordA,'The expected current research entry must update.');
    const staleResearchWrite=await accountA.from('imperium_research').update({record:{...readOwn.data.record,revision:'stale'}}).eq('user_id',userA).eq('record_id',recordA).filter('record','eq',JSON.stringify(readOwn.data.record)).select('record_id').maybeSingle();
    assert.ifError(staleResearchWrite.error);
    assert.equal(staleResearchWrite.data,null,'A stale research-tab update must not overwrite the current record.');
    const researchAfterStale=await accountA.from('imperium_research').select('record').eq('user_id',userA).eq('record_id',recordA).maybeSingle();
    assert.ifError(researchAfterStale.error);
    assert.equal(researchAfterStale.data?.record?.revision,'current');
    const readOther=await accountA.from('imperium_research').select('record').eq('record_id',recordB).maybeSingle();
    assert.ifError(readOther.error);
    assert.equal(readOther.data,null,'Account A must not read account B research through a direct table request.');

    const forgedInsert=await accountA.from('imperium_research').insert({user_id:userB,record_id:forged,record:{probe:token}}).select('record_id');
    assert.ok(forgedInsert.error||!forgedInsert.data?.length,'RLS must reject a row whose user_id is another account.');
    const transferOwn=await accountA.from('imperium_research').update({user_id:userB}).eq('user_id',userA).eq('record_id',recordA).select('user_id');
    assert.ok(transferOwn.error||!transferOwn.data?.length,'RLS WITH CHECK must prevent an owner from transferring a private row to another account.');
    const verifyOwnAfterTransfer=await accountA.from('imperium_research').select('user_id,record').eq('user_id',userA).eq('record_id',recordA).maybeSingle();
    assert.ifError(verifyOwnAfterTransfer.error);
    assert.equal(verifyOwnAfterTransfer.data?.user_id,userA,'A rejected ownership transfer must leave the record owned by account A.');
    const updateOther=await accountA.from('imperium_research').update({record:{probe:token,owner:'tampered'}}).eq('record_id',recordB).select('record_id');
    assert.ifError(updateOther.error);
    assert.equal(updateOther.data?.length||0,0,'Account A must not update account B research.');
    const deleteOther=await accountA.from('imperium_research').delete().eq('record_id',recordB).select('record_id');
    assert.ifError(deleteOther.error);
    assert.equal(deleteOther.data?.length||0,0,'Account A must not delete account B research.');
    const verifyB=await accountB.from('imperium_research').select('record').eq('user_id',userB).eq('record_id',recordB).maybeSingle();
    assert.ifError(verifyB.error);
    assert.deepEqual(verifyB.data?.record,{probe:token,owner:'B'},'Account B research must remain unchanged.');

    const crossWorkspace=await accountA.from('imperium_workspaces').select('user_id').eq('user_id',userB).maybeSingle();
    assert.ifError(crossWorkspace.error);
    assert.equal(crossWorkspace.data,null,'Account A must not read account B workspace through a direct table request.');
    const workspaceUpdate=await accountA.from('imperium_workspaces').update({workspace:{...forgeWorkspace,forge:{probe:`tampered-${token}`}},updated_at:originalWorkspace.updated_at}).eq('user_id',userB).select('user_id');
    assert.ifError(workspaceUpdate.error);
    assert.equal(workspaceUpdate.data?.length||0,0,'Account A must not update account B workspace.');
    const workspaceDelete=await accountA.from('imperium_workspaces').delete().eq('user_id',userB).select('user_id');
    assert.ifError(workspaceDelete.error);
    assert.equal(workspaceDelete.data?.length||0,0,'Account A must not delete account B workspace.');
    const verifyForgeAfterAttack=await accountB.from('imperium_workspaces').select('workspace').eq('user_id',userB).maybeSingle();
    assert.ifError(verifyForgeAfterAttack.error);
    assert.equal(verifyForgeAfterAttack.data?.workspace?.forge?.probe,forgeProbe,'A cross-account Forge mutation must leave account B data unchanged.');

    const anonymous=client();
    const anonymousRead=await anonymous.from('imperium_research').select('record_id').eq('record_id',recordB);
    assert.ok(anonymousRead.error||!anonymousRead.data?.length,'Anonymous requests must not read private research.');
    const anonymousWorkspace=await anonymous.from('imperium_workspaces').select('user_id').eq('user_id',userB).maybeSingle();
    assert.ok(anonymousWorkspace.error||anonymousWorkspace.data===null,'Anonymous requests must not read private workspaces.');
    await anonymous.auth.signOut();
  } finally {
    // Unique probe rows only. Restore B's exact existing workspace in case a policy is missing.
    await accountA.from('imperium_research').delete().eq('user_id',userA).in('record_id',[recordA]);
    await accountB.from('imperium_research').delete().eq('user_id',userB).in('record_id',[recordB,forged]);
    if(originalWorkspace) await accountB.from('imperium_workspaces').upsert(originalWorkspace,{onConflict:'user_id'});
    await accountA.auth.signOut();
    await accountB.auth.signOut();
  }
});
