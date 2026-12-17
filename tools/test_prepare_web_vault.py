#!/usr/bin/env python3
"""Verify pinned bundle hooks, cache busting, upgrades and complete restoration."""

import contextlib
import io
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
from prepare_web_vault import prepare, ROOT
from web_vault_patches import (
    ENHANCEMENT_PATCHES,
    LOCAL_PATCHES,
    ORIGINAL_ASSET,
    ORIGINAL_LAZY_ASSETS,
    patch_bundle,
    patch_lazy_bundle,
)


class PreparationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.bundle = (ROOT / 'web-vault' / ORIGINAL_ASSET).read_bytes()

    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        (self.root / 'web-vault/app').mkdir(parents=True)
        (self.root / 'web-vault' / ORIGINAL_ASSET).write_bytes(self.bundle)
        for asset in ORIGINAL_LAZY_ASSETS:
            source = ROOT / 'web-vault' / asset
            destination = self.root / 'web-vault' / asset
            destination.write_bytes(source.read_bytes())
        self.index = self.root / 'web-vault/index.html'
        self.original_index = f'<html><head></head><body><script src="{ORIGINAL_ASSET}" defer></script></body></html>'.encode()
        self.index.write_bytes(self.original_index)
        custom = self.root / 'web-vault-custom'
        custom.mkdir()
        for ext in ('js', 'css'):
            (custom / f'enhancements.{ext}').write_bytes((ROOT / 'web-vault-custom' / f'enhancements.{ext}').read_bytes())

    def prepare(self, **kwargs):
        with contextlib.redirect_stdout(io.StringIO()):
            prepare(root=self.root, **kwargs)

    def test_all_hooks_match_and_search_resets_both_terminologies(self):
        patched = patch_bundle(self.bundle, local_dev=True)
        for before, after in ENHANCEMENT_PATCHES + LOCAL_PATCHES:
            self.assertIn(after.encode(), patched)
            if before != after and before.encode() not in after.encode():
                self.assertNotIn(before.encode(), patched)
        self.assertIn(b'{sharedFolderId:t,collectionId:null,search:null}', patched)
        self.assertIn(b'{collectionId:t,sharedFolderId:null,search:null}', patched)
        self.assertIn(b'window.VaultwardenEnhancements.createCollection(this,c,u,v._)', patched)
        self.assertNotIn(b'this.collectionAdminService.create(c,u)', patched)
        self.assertIn(
            b'registerMemberCollectionSelector(this,(0,r.WQX)(w.aKT).nativeElement)', patched)
        self.assertIn(b'ngOnDestroy(){window.VaultwardenEnhancements.unregisterMemberCollectionSelector(this)}', patched)

    def test_add_menu_pipe_caches_do_not_overlap_conditional_views(self):
        patched = patch_bundle(self.bundle)
        start = patched.index(b'function PA(e,t){', patched.index(b'function vwLoginImportItem('))
        menu = patched[start:patched.index(b'class xA', start)]
        # Each property, interpolation and conditional consumes one binding.
        # A pipe cache overlapping the last conditional duplicates the item on refresh.
        bindings = menu.count(b'r.Y8G(') + menu.count(b')("') + menu.count(b'r.SpI(') + menu.count(b'r.vxM(')
        offsets = [int(slot) for slot in re.findall(rb'r\.bMT\(\d+,(\d+),', menu)]
        self.assertEqual(offsets, list(range(bindings, bindings + 8, 2)))
        self.assertIn(f'(1,PA,15,{bindings + 8},"div")'.encode(), patched)

    @unittest.skipUnless(shutil.which('node'), 'Node.js is needed for compiled collection dialog tests')
    def test_collection_dialog_footer_routes_and_enables_the_current_tabs_save(self):
        patched = patch_bundle(self.bundle)
        tab_group = patched.index(b'N.nVh(7,Fe,')
        start = patched.rindex(b'template:function(e,t){', 0, tab_group) + len(b'template:')
        end = patched.index(b',dependencies:', tab_group)
        script = r"""
const assert = require('node:assert/strict');
const vm = require('node:vm');
const slots = new Map();
let index;
const bind = (key, value) => { slots.set(index + ':' + key, value); return bind; };
const N = {
  Y8G: bind, R7$: (n = 1) => { index += n; }, vxM() {},
  bMT: (_pipe, _binding, value) => value,
  SpI: (_before, text) => slots.set(index + ':text', text),
};
const template = vm.runInNewContext('(' + require('node:fs').readFileSync(0, 'utf8') + ')', { N });
const component = { formGroup: { invalid: true }, editMode: true, dialogReadonly: false,
  loading: () => false, submit() {}, vwSaveDescendantReaders() {}, showDeleteButton: () => false,
  buttonDisplayName$: 'Save' };
function footer(tab, roleDirty) {
  component.tabIndex = () => tab;
  component.vwReaderSaveEnabled = () => roleDirty;
  slots.clear();
  index = 0;
  template(2, component);
  return [slots.get('0:bitSubmit'), slots.get('9:disabled'), slots.get('10:text')];
}
for (const tab of [0, 1]) {
  assert.deepEqual(footer(tab, false), [component.submit, false, 'Save']);
  assert.deepEqual(footer(tab, true), [component.submit, false, 'Save']);
}
assert.deepEqual(footer(2, false), [component.vwSaveDescendantReaders, true, '保存角色']);
assert.deepEqual(footer(2, true), [component.vwSaveDescendantReaders, false, '保存角色']);
"""
        result = subprocess.run(['node', '-e', script], input=patched[start:end].decode(),
                                text=True, capture_output=True, check=False)
        self.assertEqual(result.returncode, 0, result.stderr[-2000:])

    def test_admin_collection_chunk_hook_is_pinned_and_rewrites_runtime_filename(self):
        asset, spec = next(iter(ORIGINAL_LAZY_ASSETS.items()))
        original = (ROOT / 'web-vault' / asset).read_bytes()
        patched = patch_lazy_bundle(original, asset)
        self.assertIn(b'window.VaultwardenEnhancements.searchOrganizationVaultCiphers', patched)
        self.assertNotIn(
            b'if(yield this.searchService.isSearchable(i)){return(yield '
            b'this.searchService.searchCiphers(o,s,i,e)).filter(r)}return e.filter(r)',
            patched,
        )
        self.prepare()
        generated = [
            path for path in (self.root / 'web-vault').glob('397.*.js')
            if path.name != asset
        ]
        self.assertEqual(len(generated), 1)
        generated_name = generated[0].name
        main = (self.root / 'web-vault/app').glob('main.*.vaultwarden.js')
        main_bytes = next(main).read_bytes()
        self.assertIn(generated_name.split('.')[1].encode(), main_bytes)
        self.assertIn(b'this.collectionService.nestedCollections$,this.accountService.activeAccount$', patched)
        self.assertIn(b'this.vwSearchUserId$', patched)
        self.assertIn(b'(0,m.n)(([e,t,i,n,o,s,r,a,l])=>', patched)
        self.assertIn(b'this.router.navigate([],{queryParams:{search:Mt.A.', patched)
        self.assertIn(b'.subscribe(e=>window.VaultwardenEnhancements.searchMatchesInput(e)&&', patched)

    def test_modified_lazy_chunk_fails_without_updating_index(self):
        asset = next(iter(ORIGINAL_LAZY_ASSETS))
        (self.root / 'web-vault' / asset).write_bytes(b'unsupported')
        with self.assertRaisesRegex(ValueError, 'lazy chunk differs'):
            self.prepare()
        self.assertEqual(self.index.read_bytes(), self.original_index)

    def test_prepare_is_idempotent_and_restore_is_exact(self):
        self.prepare(local_dev=True)
        once = self.index.read_bytes()
        self.prepare(local_dev=True)
        self.assertEqual(once, self.index.read_bytes())
        self.assertLess(once.index(b'app/vaultwarden.'), once.index(b'app/main.'))
        self.prepare(restore=True)
        self.assertEqual(self.index.read_bytes(), self.original_index)
        self.assertEqual((self.root / 'web-vault' / ORIGINAL_ASSET).read_bytes(), self.bundle)

    def test_product_mode_keeps_local_auto_unlock_disabled(self):
        patched = patch_bundle(self.bundle)
        self.assertIn(LOCAL_PATCHES[0][0].encode(), patched)
        self.assertIn(LOCAL_PATCHES[1][0].encode(), patched)
        self.prepare()
        self.prepare(local_dev=True)
        self.prepare()

    def test_descendant_search_observes_scope_and_account_changes_without_queuing_stale_results(self):
        patched = patch_bundle(self.bundle)
        self.assertIn(
            b'a=(0,Ke.z)([o,i,this.currentSearchText$,r,this.accountService.activeAccount$]).pipe(',
            patched)
        self.assertIn(
            b'(0,Le.n)(([t,i,n,r,s])=>null!=s&&s.id===e?'
            b'window.VaultwardenEnhancements.searchVaultCiphers(this,e,t,i,n,r,Bh.Jpj,u._)'
            b':Promise.resolve([]))', patched)
        self.assertNotIn(
            b'a=(0,Ke.z)([o,i,this.currentSearchText$]).pipe(', patched)
        # Search still receives the original filter factory; no global predicate is widened.
        start = self.bundle.index(b'function Ib(e){')
        end = self.bundle.index(b'const Bb=', start)
        self.assertIn(self.bundle[start:end], patched)

    @unittest.skipUnless(shutil.which('node'), 'Node.js is needed for JavaScript syntax validation')
    def test_generated_bundles_have_valid_javascript_syntax(self):
        for local_dev in (False, True):
            result = subprocess.run(
                ['node', '--check'], input=patch_bundle(self.bundle, local_dev),
                capture_output=True, check=False)
            error = re.search(rb'SyntaxError:[^\n]*', result.stderr)
            self.assertEqual(result.returncode, 0, error.group().decode() if error else 'Syntax check failed')
        for asset in ORIGINAL_LAZY_ASSETS:
            result = subprocess.run(
                ['node', '--check'],
                input=patch_lazy_bundle((ROOT / 'web-vault' / asset).read_bytes(), asset),
                capture_output=True, check=False)
            error = re.search(rb'SyntaxError:[^\n]*', result.stderr)
            self.assertEqual(result.returncode, 0, error.group().decode() if error else 'Lazy syntax check failed')

    @unittest.skipUnless(shutil.which('node'), 'Node.js is needed for pinned search integration tests')
    def test_pinned_search_preserves_existing_filters_and_checks_the_active_account(self):
        patched = patch_bundle(self.bundle)
        start = patched.index(b'function Ib(e){')
        end = patched.index(b'const Bb=', start)
        projection = re.findall(
            rb'\(0,Le\.n\)\((\(\[t,i,n,r,s\]\)=>null!=s&&s.id===e\?.*?:Promise.resolve\(\[\]\))\)',
            patched)
        self.assertEqual(len(projection), 1)
        payload = json.dumps({
            'factory': patched[start:end].decode(),
            'projection': projection[0].decode(),
            'runtime': str(ROOT / 'web-vault-custom/enhancements.js'),
        })
        script = r"""
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const input = JSON.parse(fs.readFileSync(0, 'utf8'));
const makeFilter = vm.runInNewContext('(' + input.factory + ')', {
  k: { n: { getType: c => c.type, isDeleted: c => !!c.deleted, isArchived: c => !!c.archived } },
  Bt: { gC: { Login: 1, SecureNote: 2, Card: 3, Identity: 4, SshKey: 5,
    BankAccount: 6, DriversLicense: 7, Passport: 8 } },
  dn: { I_: 'unassigned' }, ly: 'all',
});
let searches = 0;
const component = {
  cipherService: { failedToDecryptCiphers$: () => [] },
  searchService: {
    isSearchable: async text => !!text?.trim(),
    searchCiphersBasic: (candidates) => { searches++; return candidates; },
    searchCiphers: async (user, org, text, candidates) => { searches++; return candidates; },
  },
};
const project = vm.runInNewContext('(function(){return ' + input.projection + ';})', {
  window: { VaultwardenEnhancements: require(input.runtime) }, Bh: { Jpj: makeFilter },
  u: { _: async value => value }, e: 'active-user',
}).call(component);
const node = (id, name, children = []) =>
  ({ node: { id, fullName: name, organizationId: 'org' }, children });
const nodes = [node('parent', 'A', [node('child', 'A/B')])];
const item = (id, extra = {}) => ({ id, organizationId: 'org', collectionIds: ['child'],
  type: 1, favorite: false, folderId: null, ...extra });
const ciphers = [item('login'), item('favorite', { favorite: true }),
  item('folder', { folderId: 'folder' }), item('note', { type: 2 }),
  item('card', { type: 3 }), item('archived', { archived: true }),
  item('deleted', { deleted: true }), item('sibling', { collectionIds: ['sibling'] })];
async function search(filter = {}, account = { id: 'active-user' }, tree = nodes, text = 'demo') {
  return Array.from(await project(
    [ciphers, { collectionId: 'parent', ...filter }, text, tree, account]), c => c.id);
}
(async () => {
  assert.deepEqual(await search(), ['login', 'favorite', 'folder', 'note', 'card']);
  assert.deepEqual(await search({ type: 'login' }), ['login', 'favorite', 'folder']);
  assert.deepEqual(await search({ type: 'favorites' }), ['favorite']);
  assert.deepEqual(await search({ type: 'note' }), ['note']);
  assert.deepEqual(await search({ type: 'card' }), ['card']);
  assert.deepEqual(await search({ folderId: 'folder' }), ['folder']);
  assert.deepEqual(await search({ folderId: 'unassigned', type: 'login' }), ['login', 'favorite']);
  assert.deepEqual(await search({ type: 'archive' }), ['archived']);
  assert.deepEqual(await search({ type: 'trash' }), ['deleted']);
  assert.deepEqual(await search({ organizationId: 'other' }), []);
  assert.deepEqual(await search({ collectionId: 'all', organizationId: 'org' }),
    ['login', 'favorite', 'folder', 'note', 'card', 'sibling']);
  assert.deepEqual(await search({ collectionId: 'all', organizationId: 'org', type: 'trash' }), ['deleted']);
  assert.deepEqual(await search({ collectionId: 'all' }, { id: 'active-user' }, nodes, ''), []);
  assert.deepEqual(await search({}, undefined, []), []);
  assert.deepEqual(await search({}, undefined, nodes, ''), []);
  const before = searches;
  assert.deepEqual(await search({}, { id: 'other-user' }), []);
  assert.deepEqual(await search({}, null), []);
  assert.equal(searches, before);
})().catch(error => { console.error(error); process.exitCode = 1; });
"""
        result = subprocess.run(
            ['node', '-e', script], input=payload, text=True, capture_output=True, check=False)
        self.assertEqual(result.returncode, 0, result.stderr[-2000:])

    @unittest.skipUnless(shutil.which('node'), 'Node.js is needed for pinned admin search integration')
    def test_actual_admin_projection_passes_filter_factory_and_guards_accounts(self):
        asset = next(iter(ORIGINAL_LAZY_ASSETS))
        patched = patch_lazy_bundle((ROOT / 'web-vault' / asset).read_bytes(), asset)
        projection = re.findall(
            rb'\(0,m\.n\)\((\(\[e,t,i,n,o,s,r,a,l\]\)=>.*?:Promise.resolve\(\[\]\))\)', patched)
        self.assertEqual(len(projection), 1)
        start = self.bundle.index(b'function Ib(e){')
        end = self.bundle.index(b'const Bb=', start)
        payload = json.dumps({
            'factory': self.bundle[start:end].decode(),
            'projection': projection[0].decode(),
            'runtime': str(ROOT / 'web-vault-custom/enhancements.js'),
        })
        script = r"""
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const input = JSON.parse(fs.readFileSync(0, 'utf8'));
const makeFilter = vm.runInNewContext('(' + input.factory + ')', {
  k: { n: { getType: c => c.type, isDeleted: c => !!c.deleted, isArchived: c => !!c.archived } },
  Bt: { gC: { Login: 1, SecureNote: 2, Card: 3, Identity: 4, SshKey: 5,
    BankAccount: 6, DriversLicense: 7, Passport: 8 } },
  dn: { I_: 'unassigned' }, ly: 'all',
});
let searches = 0;
const component = { searchService: {
  isSearchable: async text => !!text?.trim(),
  searchCiphersBasic: (candidates) => { searches++; return [...candidates, { ...candidates[0] }]; },
  searchCiphers: async (user, org, text, candidates) => {
    searches++;
    assert.equal(user, 'user');
    assert.equal(org, 'org');
    return [...candidates, { ...candidates[0] }];
  },
} };
const project = vm.runInNewContext('(function(){return ' + input.projection + ';})', {
  window: { VaultwardenEnhancements: require(input.runtime) }, d: { Jpj: makeFilter },
}).call(component);
const node = (id, fullName, children = []) =>
  ({ node: { id, fullName, organizationId: 'org' }, children });
const nodes = [node('parent', 'A', [node('child', 'A/B')])];
const item = (id, collectionIds, extra = {}) =>
  ({ id, collectionIds, organizationId: 'org', type: 1, ...extra });
const parent = item('parent-item', ['parent']);
const child = item('child-item', ['child']);
const note = item('note', ['child'], { type: 2 });
const ciphers = [parent, child, note, item('sibling', ['outside']),
  item('foreign', ['child'], { organizationId: 'foreign' })];
async function search({ filter = {}, text = 'demo', restricted = false,
  account = { id: 'user' }, originalUser = 'user', user = 'user', collections = nodes } = {}) {
  return Array.from(await project([ciphers, { organizationId: 'org', collectionId: 'parent', ...filter },
    text, restricted, user, 'org', collections, account, originalUser]), c => c.id);
}
(async () => {
  assert.deepEqual(await search({ text: '' }), ['parent-item']);
  assert.deepEqual(await search(), ['parent-item', 'child-item', 'note']);
  assert.deepEqual(await search({ filter: { type: 'login' } }), ['parent-item', 'child-item']);
  assert.deepEqual(await search({ restricted: true }), ['child-item', 'note']);
  assert.deepEqual(await search({ restricted: true, text: '' }), []);
  assert.deepEqual(await search({ filter: { collectionId: 'missing' } }), []);
  assert.deepEqual(await search({ collections: [] }), []);
  assert.deepEqual(await search({ filter: { organizationId: 'foreign' } }), []);
  assert.deepEqual(await search({ filter: { collectionId: undefined } }),
    ['parent-item', 'child-item', 'note', 'sibling']);
  assert.deepEqual(await search({ filter: { collectionId: 'all' }, text: 'd' }),
    ['parent-item', 'child-item', 'note', 'sibling']);
  const before = searches;
  assert.deepEqual(await search({ account: null }), []);
  assert.deepEqual(await search({ account: { id: 'other' } }), []);
  assert.deepEqual(await search({ account: { id: 'other' }, user: 'other' }), []);
  assert.equal(searches, before);
})().catch(error => { console.error(error); process.exitCode = 1; });
"""
        result = subprocess.run(
            ['node', '-e', script], input=payload, text=True, capture_output=True, check=False)
        self.assertEqual(result.returncode, 0, result.stderr[-3000:])

    @unittest.skipUnless(shutil.which('node'), 'Node.js is needed for directory search integration')
    def test_both_compiled_directory_projections_use_one_matcher_and_guard_accounts(self):
        patched_main = patch_bundle(self.bundle)
        asset = next(iter(ORIGINAL_LAZY_ASSETS))
        patched_admin = patch_lazy_bundle((ROOT / 'web-vault' / asset).read_bytes(), asset)
        personal = re.findall(
            rb'\(0,g\.T\)\((\(\[t,i,n,r\]\)=>r\?\.id===e\?'
            rb'window\.VaultwardenEnhancements\.searchVaultCollections\(t,i,n\):\[\])\)', patched_main)
        admin = re.findall(
            rb'\(0,r\.T\)\((\(\[e,t,i,n,s,o,u,h\]\)=>\{.*?'
            rb'return n===Ot\.AddAccess.*?\{collections:a,showAddAccessToggle:l\}\})\)', patched_admin)
        self.assertEqual(len(personal), 1)
        self.assertEqual(len(admin), 1)
        self.assertIn(b'get searchPlaceholder(){return"searchVault"}', patched_main)
        self.assertIn(b'get searchPlaceholder(){return"searchVault"}', patched_admin)
        self.assertNotIn(b'"searchCollection","searchSharedFolder"', patched_admin)
        payload = json.dumps({
            'personal': personal[0].decode(), 'admin': admin[0].decode(),
            'runtime': str(ROOT / 'web-vault-custom/enhancements.js'),
        })
        script = r"""
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const input = JSON.parse(fs.readFileSync(0, 'utf8'));
const context = { window: { VaultwardenEnhancements: require(input.runtime) }, e: 'user',
  Ot: { AddAccess: 1 } };
const personal = vm.runInNewContext('(' + input.personal + ')', context);
const admin = vm.runInNewContext('(' + input.admin + ')', context);
const node = (id, fullName, children = []) =>
  ({ node: { id, fullName, name: fullName.split('/').pop(), organizationId: 'org' }, children });
const tree = [node('parent', 'A', [node('child', 'A/密')]), node('other', 'Other')];
const filter = { organizationId: 'org', collectionId: 'all' };
const org = { id: 'org', allowAdminAccessToAllCollectionItems: false, canEditUnmanagedCollections: true };
const ids = rows => Array.from(rows, r => r.id);
const run = (account = { id: 'user' }, user = 'user', organization = org, text = ' 密 ') => {
  const a = admin([tree, filter, text, 0, user, organization, account, 'user']);
  return { p: ids(personal([tree, filter, text, account])), a: ids(a.collections) };
};
assert.deepEqual(run(), { p: ['child'], a: ['child'] });
assert.deepEqual(run(null), { p: [], a: [] });
assert.deepEqual(run({ id: 'other' }, 'other'), { p: [], a: [] });
assert.deepEqual(run({ id: 'user' }, 'user', { ...org, id: 'foreign' }).a, []);
assert.deepEqual(run({ id: 'user' }, 'user', org, ' >name:demo '), { p: [], a: [] });
tree[0].children[0].node.unmanaged = true;
const add = admin([tree, filter, '', 1, 'user', org, { id: 'user' }, 'user']);
assert.equal(add.showAddAccessToggle, false);
const found = admin([tree, filter, '密', 1, 'user', org, { id: 'user' }, 'user']);
assert.equal(found.showAddAccessToggle, true);
assert.deepEqual(ids(found.collections), ['child']);
"""
        result = subprocess.run(
            ['node', '-e', script], input=payload, text=True, capture_output=True, check=False)
        self.assertEqual(result.returncode, 0, result.stderr[-3000:])

    def test_resources_get_new_urls_when_changed(self):
        self.prepare()
        before = self.index.read_bytes()
        with (self.root / 'web-vault-custom/enhancements.css').open('a') as css:
            css.write('\n/* test update */\n')
        self.prepare()
        self.assertNotEqual(before, self.index.read_bytes())

    def test_old_local_bundle_reference_upgrades(self):
        legacy = 'app/main.26daa49d74f4ecb791b8.local-dev.js'
        (self.root / 'web-vault' / legacy).write_bytes(b'legacy placeholder')
        self.index.write_bytes(self.original_index.replace(ORIGINAL_ASSET.encode(), legacy.encode()))
        self.prepare(local_dev=True)
        self.assertNotIn(legacy.encode(), self.index.read_bytes())

    def test_unsupported_bundle_fails_without_changing_index(self):
        (self.root / 'web-vault' / ORIGINAL_ASSET).write_bytes(b'unsupported')
        with self.assertRaisesRegex(ValueError, 'differs'):
            self.prepare()
        self.assertEqual(self.index.read_bytes(), self.original_index)


if __name__ == '__main__':
    unittest.main()
