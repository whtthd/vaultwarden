"""Exact, reviewable hooks for the upstream 2026.10.1 web-vault bundle."""

ORIGINAL_ASSET = "app/main.1176a28a68b7b4809391.js"
ORIGINAL_SHA256 = "5defb27621655bc05a54d042e32ce21d66dadd337b3bc60bc0cb49c234e441d1"
ORIGINAL_LAZY_ASSETS = {
    "397.140f77b7f5a3e6236b43.js": {
        "sha256": "c70e9e531e63c7321f38eafaa8082d96f04440889c555f4c2fe27c8952743bb8",
        "patches": [
            (
                'get searchPlaceholder(){var e;const t=this.activeFilter();return t.isDeleted?'
                '"searchTrash":t.cipherType===ui.gC.Login?"searchLogin":t.cipherType===ui.gC.Card?'
                '"searchCard":t.cipherType===ui.gC.BankAccount?"searchBankAccount":'
                't.cipherType===ui.gC.Identity?"searchIdentity":t.cipherType===ui.gC.SecureNote?'
                '"searchSecureNote":t.cipherType===ui.gC.SshKey?"searchSshKey":'
                't.cipherType===ui.gC.Passport?"searchPassport":t.cipherType===ui.gC.DriversLicense?'
                '"searchDriversLicense":(null===(e=t.selectedCollectionNode)||void 0===e?void 0:e.node)?'
                'this.vfo1TerminologyService.enabled()?"searchSharedFolder":"searchCollection":"searchVault"}',
                'get searchPlaceholder(){return"searchVault"}',
            ),
            (
                '("placeholder",E.i5U(1,2,"searchCollection","searchSharedFolder"))',
                '("placeholder",E.i5U(1,2,"searchVault","searchVault"))',
            ),
            (
                'this.ciphers$=(0,b.z)([this.allCiphers$,this.filter$,this.currentSearchText$,'
                'this.showCollectionAccessRestricted$,this.userId$,this.organizationId$]).pipe('
                '(0,pt.p)(([e,t])=>null!=e&&null!=t),(0,Ie.H)(e=>qi(this,[e],void 0,'
                'function*([e,t,i,n,o,s]){if(void 0===t.collectionId&&void 0===t.type)return[];'
                'if(n)return[];const r=(0,d.Jpj)(t);if(yield this.searchService.isSearchable(i)){'
                'return(yield this.searchService.searchCiphers(o,s,i,e)).filter(r)}return e.filter(r)}))',
                'this.vwSearchUserId$=this.userId$.pipe((0,He.$)(),'
                '(0,v.t)({bufferSize:1,refCount:!1})),'
                'this.ciphers$=(0,b.z)([this.allCiphers$,this.filter$,this.currentSearchText$,'
                'this.showCollectionAccessRestricted$,this.userId$,this.organizationId$,'
                'this.collectionService.nestedCollections$,this.accountService.activeAccount$,'
                'this.vwSearchUserId$]).pipe((0,pt.p)(([e,t])=>null!=e&&null!=t),'
                '(0,m.n)(([e,t,i,n,o,s,r,a,l])=>a?.id===o&&o===l?'
                'window.VaultwardenEnhancements.searchOrganizationVaultCiphers('
                'this,o,s,e,t,i,r,n,d.Jpj):Promise.resolve([]))',
            ),
            (
                '.subscribe(e=>this.router.navigate([],{queryParams:{search:Mt.A.isNullOrEmpty(e)?null:e}',
                '.subscribe(e=>window.VaultwardenEnhancements.searchMatchesInput(e)&&'
                'this.router.navigate([],{queryParams:{search:Mt.A.isNullOrEmpty(e)?null:e}',
            ),
            (
                'const l=(0,b.z)([this.nestedCollections$,n,s,this._addAccessStatus$,e,i]).pipe('
                '(0,pt.p)(([e,t])=>null!=e&&null!=t),(0,Ie.H)(e=>Yt(this,[e],void 0,'
                'function*([e,t,i,n,,o]){var s;if(t.collectionId===Te.I_||void 0===t.collectionId&&'
                'void 0!==t.type)return{collections:[],showAddAccessToggle:!1};let r=[];'
                'if(void 0===t.collectionId||t.collectionId===d.u8Z)r=e;else{'
                'const i=Qt.F.getTreeNodeObjectFromList(e,t.collectionId);'
                'r=null!==(s=null==i?void 0:i.children)&&void 0!==s?s:[]}let a=[];'
                'if(yield this.searchService.isSearchable(i)){const e=(0,_t.eO)(r);'
                'a=this.searchPipe.transform(e,i,e=>e.name,e=>e.id)}else a=r.map(e=>e.node);'
                'const l=!o.allowAdminAccessToAllCollectionItems&&o.canEditUnmanagedCollections&&'
                'a.some(e=>e.unmanaged);return n===Ot.AddAccess&&l&&(a=a.filter(e=>e.unmanaged)),'
                '{collections:a,showAddAccessToggle:l}}))',
                'this.vwSearchUserId$=e.pipe((0,He.$)(),(0,v.t)({bufferSize:1,refCount:!1}));'
                'const l=(0,b.z)([this.nestedCollections$,n,s,this._addAccessStatus$,e,i,'
                'this.accountService.activeAccount$,this.vwSearchUserId$]).pipe('
                '(0,pt.p)(([e,t])=>null!=e&&null!=t),(0,r.T)(([e,t,i,n,s,o,u,h])=>{'
                'if(u?.id!==s||s!==h||o.id!==t.organizationId)'
                'return{collections:[],showAddAccessToggle:!1};'
                'let a=window.VaultwardenEnhancements.searchVaultCollections(e,t,i,!0);'
                'const l=!o.allowAdminAccessToAllCollectionItems&&o.canEditUnmanagedCollections&&'
                'a.some(e=>e.unmanaged);return n===Ot.AddAccess&&l&&(a=a.filter(e=>e.unmanaged)),'
                '{collections:a,showAddAccessToggle:l}})',
            ),
        ],
    },
}
LOCAL_ORIGIN = (
    '(window.location.protocol==="https:"&&window.location.port==="8001"&&'
    '["127.0.0.1","localhost","[::1]"].includes(window.location.hostname))'
)
LOCAL_PATCHES = [
    (
        'case b.Lw.Never:return this.platformUtilsService.isDev();default:',
        'case b.Lw.Never:return this.platformUtilsService.isDev()||' + LOCAL_ORIGIN + ';default:',
    ),
    (
        'provide:Ue.G$,useClass:wa.g2,deps:[]',
        'provide:Ue.G$,useClass:' + LOCAL_ORIGIN + '?Fb:wa.g2,deps:[]',
    ),
]
# A third native bit-tab adds one conditional binding to the collection tab group.
# Its four existing pure pipes must start one slot later in the Angular view.
COLLECTION_TAB_BINDINGS = (
    'N.Y8G("selectedIndex",n.tabIndex()),N.R7$(),N.Y8G("label",N.mNQ(N.i5U(2,16,"collectionInfo","details"))),'
    'N.R7$(4),N.JRh(N.bMT(6,19,"name")),N.R7$(3),N.vxM(n.showOrgSelector()?8:-1),N.R7$(3),'
    'N.JRh(N.i5U(12,21,"nestCollectionUnder","nestSharedFolderUnder")),N.R7$(3),'
    'N.Y8G("value",void 0)("label",N.i5U(15,24,"noCollection","noSharedFolder")),N.R7$(2),'
    'N.vxM(n.deletedParentName()?16:-1),N.R7$(),N.Dyx(n.nestOptions()),N.R7$(2),'
    'N.vxM((e=n.externalId())?19:-1,e),N.R7$(),N.Y8G("label",n.accessTabLabel),N.R7$(2),'
    'N.vxM(n.dialogReadonly?22:-1),N.R7$(),N.vxM(n.dialogReadonly?-1:23),N.R7$(),'
    'N.vxM(n.formGroup.controls.access.hasError("managePermissionRequired")&&!n.showAddAccessWarning()?24:-1),'
    'N.R7$(),N.vxM(null!=(t=n.organization())&&t.useGroups?25:-1),N.R7$(),N.vxM(null!=(i=n.organization())&&i.useGroups?-1:26)'
)
COLLECTION_TAB_BINDINGS_WITH_READERS = COLLECTION_TAB_BINDINGS
for old_slot, new_slot in ((24, 25), (21, 22), (19, 20), (16, 17)):
    COLLECTION_TAB_BINDINGS_WITH_READERS = COLLECTION_TAB_BINDINGS_WITH_READERS.replace(
        f',{old_slot},"', f',{new_slot},"')
COLLECTION_TAB_BINDINGS_WITH_READERS += (
    ',N.R7$(),N.vxM(window.VaultwardenEnhancements.canEditDescendantReaders(n)?27:-1)'
)

ENHANCEMENT_PATCHES = [
    (COLLECTION_TAB_BINDINGS, COLLECTION_TAB_BINDINGS_WITH_READERS),
    (
        'function Fe(e,t){if(1&e){const e=N.RV6();N.j41(0,"bit-tab-group",12)',
        'function vwReaderTab(e,t){1&e&&(N.j41(0,"bit-tab",13),N.nrm(1,"div",29),N.k0s()),2&e&&N.Y8G("label","子集合只读角色")}function Fe(e,t){if(1&e){const e=N.RV6();N.j41(0,"bit-tab-group",12)',
    ),
    (
        'N.nVh(26,Re,5,13,"bit-access-selector",22),N.k0s()()}',
        'N.nVh(26,Re,5,13,"bit-access-selector",22),N.k0s(),N.nVh(27,vwReaderTab,2,1,"bit-tab",13),N.k0s()}',
    ),
    (
        'N.nVh(7,Fe,27,27,"bit-tab-group",4)',
        'N.nVh(7,Fe,28,28,"bit-tab-group",4)',
    ),
    (
        '["type","warning",3,"title"],[1,"bwi","bwi-error"]],template:function(e,t){1&e&&(N.j41(0,"form",1)',
        '["type","warning",3,"title"],[1,"bwi","bwi-error"],[1,"vw-descendant-reader-content"]],template:function(e,t){1&e&&(N.j41(0,"form",1)',
    ),
    (
        '44746(e,t,i){"use strict";i.d(t,{G:()=>Pe,j:()=>Ge});var n=i(11217)',
        '44746(e,t,i){"use strict";i.d(t,{G:()=>Pe,j:()=>Ge});var vwCollectionSubject=i(87806).B,n=i(11217)',
    ),
    (
        'this.organization=(0,s.ot)(this.organization$),this.allCollections$=this.selectedOrgId$.pipe(',
        'this.organization=(0,s.ot)(this.organization$),this.vwSavedCollections=new vwCollectionSubject(),'
        'this.vwReaderSaveEnabled=(0,n.vPA)(!1),this.allCollections$=this.selectedOrgId$.pipe(',
    ),
    (
        't=>this.collectionAdminService.collectionAdminViews$(e,t))):(0,h.of)([])),(0,u.t)({refCount:!0,bufferSize:1})),this.collection$=',
        't=>this.collectionAdminService.collectionAdminViews$(e,t))):(0,h.of)([])),'
        '(0,l.n)(e=>this.vwSavedCollections.pipe((0,c.Z)(e))),'
        '(0,u.t)({refCount:!0,bufferSize:1})),this.collection$=',
    ),
    (
        'N.Y8G("formGroup",t.formGroup)("bitSubmit",t.submit),N.R7$(2),N.vxM(t.editMode?2:-1)',
        'N.Y8G("formGroup",t.formGroup)("bitSubmit",2===t.tabIndex()?t.vwSaveDescendantReaders:t.submit),N.R7$(2),N.vxM(t.editMode?2:-1)',
    ),
    (
        'N.Y8G("disabled",t.loading()||t.dialogReadonly),N.R7$(),N.SpI(" ",N.bMT(12,14,N.bMT(11,12,t.buttonDisplayName$))," ")',
        'N.Y8G("disabled",t.loading()||t.dialogReadonly||2===t.tabIndex()&&!t.vwReaderSaveEnabled()),N.R7$(),N.SpI(" ",2===t.tabIndex()?"保存角色":N.bMT(12,14,N.bMT(11,12,t.buttonDisplayName$))," ")',
    ),
    (
        'this.i18nService.t(g,c.name)}),this.close(U.R.Saved,h)',
        'this.i18nService.t(g,c.name)}),window.VaultwardenEnhancements.keepReaderDraft(this,h)||this.close(U.R.Saved,h)',
    ),
    (
        'close(e,t){this.dialogRef.close({action:e,collection:t})}}function xe(e)',
        'close(e,t){this.dialogRef.close(e===U.R.Canceled&&this.vwSavedResult?this.vwSavedResult:{action:e,collection:t})}}function xe(e)',
    ),
    (
        'get searchPlaceholder(){var e,t;return this.activeFilter.isFavorites?"searchFavorites":'
        'this.activeFilter.isDeleted?"searchTrash":this.activeFilter.isArchived?"searchArchive":'
        'this.activeFilter.cipherType===nu.gC.Login?"searchLogin":'
        'this.activeFilter.cipherType===nu.gC.Card?"searchCard":'
        'this.activeFilter.cipherType===nu.gC.Identity?"searchIdentity":'
        'this.activeFilter.cipherType===nu.gC.SecureNote?"searchSecureNote":'
        'this.activeFilter.cipherType===nu.gC.SshKey?"searchSshKey":'
        'this.activeFilter.cipherType===nu.gC.BankAccount?"searchBankAccount":'
        'this.activeFilter.cipherType===nu.gC.Passport?"searchPassport":'
        'this.activeFilter.cipherType===nu.gC.DriversLicense?"searchDriversLicense":'
        '(null===(e=this.activeFilter.selectedFolderNode)||void 0===e?void 0:e.node)?'
        'this.vfo1TerminologyService.enabled()?"searchMyFolder":"searchFolder":'
        '(null===(t=this.activeFilter.selectedCollectionNode)||void 0===t?void 0:t.node)?'
        'this.vfo1TerminologyService.enabled()?"searchSharedFolder":"searchCollection":'
        '"MyVault"===this.activeFilter.organizationId?"searchMyVault":'
        'this.activeFilter.organizationId?"searchOrganization":"searchVault"}',
        'get searchPlaceholder(){return"searchVault"}',
    ),
    (
        'collectionQueryParams(e){const t=null!=e?e:null;return this.enabled()?'
        '{sharedFolderId:t,collectionId:null}:{collectionId:t,sharedFolderId:null}}',
        'collectionQueryParams(e){const t=null!=e?e:null;return this.enabled()?'
        '{sharedFolderId:t,collectionId:null,search:null}:{collectionId:t,sharedFolderId:null,search:null}}',
    ),
    (
        'this.previousRef=this.service.scrollableRef(),this.service.scrollableRef.set(this.ref)',
        'this.previousRef=this.service.scrollableRef(),this.service.scrollableRef.set(this.ref),'
        'window.VaultwardenEnhancements.registerScrollHost(this)',
    ),
    (
        'ngOnDestroy(){this.service.scrollableRef()===this.ref&&this.service.scrollableRef.set(this.previousRef)}',
        'ngOnDestroy(){window.VaultwardenEnhancements.unregisterScrollHost(this),'
        'this.service.scrollableRef()===this.ref&&this.service.scrollableRef.set(this.previousRef)}',
    ),
    (
        'static nestedTraverse(e,t,i,s,o,a){if(i.length<=t)return;',
        'static nestedTraverse(e,t,i,s,o,a){if(s.organizationId)return '
        'window.VaultwardenEnhancements.nestedCollectionTraverse(e,t,i,s,o,a,(e,t,i)=>new n.n(e,t,i));'
        'if(i.length<=t)return;',
    ),
    (
        'this.params.showOrgSelector&&this.showOrgSelector.set(!0),'
        'this.formGroup.patchValue({selectedOrg:this.params.organizationId},{emitEvent:!1}),this.organizationSelected',
        'this.params.showOrgSelector&&this.showOrgSelector.set(!0),'
        'this.formGroup.patchValue({selectedOrg:this.params.organizationId},{emitEvent:!1}),'
        'window.VaultwardenEnhancements.registerCollectionDialog(this,e,v._,i(3588).ky,Me),this.organizationSelected',
    ),
    (
        'this.collectionAdminService.update(c,u)',
        'window.VaultwardenEnhancements.saveCollection(this,c,u,v._)',
    ),
    (
        'this.collectionAdminService.create(c,u)',
        'window.VaultwardenEnhancements.createCollection(this,c,u,v._)',
    ),
    (
        'fromCollectionResponse(t,this.encryptService,i[e])}));return yield Promise.all(n)})}encrypt(e,t,i)',
        'fromCollectionResponse(t,this.encryptService,i[e])}));'
        'return window.VaultwardenEnhancements.rememberCollectionSnapshot(yield Promise.all(n),t)})}encrypt(e,t,i)',
    ),
    (
        '86079(e,t,i){"use strict";i.d(t,{X:()=>hi});var n=i(68108)',
        '86079(e,t,i){"use strict";i.d(t,{X:()=>hi});'
        'const vwImportInject=i(11217).WQX,vwImportOrg=i(67553).PV,vwImportCollections=i(21571).vE;'
        'var n=i(68108)',
    ),
    (
        'this.sdkService=u,this.importOptions=ii.eV,this.sdkImporters=',
        'this.sdkService=u,this.vwOrganizations=vwImportInject(vwImportOrg),'
        'this.vwCollections=vwImportInject(vwImportCollections),this.importOptions=ii.eV,this.sdkImporters=',
    ),
    # Recompute destinations when switching between TXT and upstream formats.
    (
        '17231(e,t,i){"use strict";i.d(t,{P:()=>di});var n=i(46758)',
        '17231(e,t,i){"use strict";i.d(t,{P:()=>di});const vwStartWith=i(34949).Z,'
        'vwImportData=i(88744).Qs,vwFirstValue=i(68108)._;var n=i(46758)',
    ),
    (
        '(0,m.v)(this.collectionService.decryptedCollections$(e)),(0,v.T)(([e,t])=>'
        'e.filter(e=>t.some(t=>t.organizationId===e.id&&t.manage))',
        '(0,m.v)(this.collectionService.decryptedCollections$(e),this.formGroup.controls.format.valueChanges'
        '.pipe(vwStartWith(this.formGroup.controls.format.value))),(0,v.T)(([e,t,r])=>'
        'e.filter(e=>t.some(t=>window.VaultwardenEnhancements.importDestination(t,e,r)))',
    ),
    # Collection shortcut in the native Add menu. The extra embedded view
    # follows the existing collection item and uses its menu-button directive.
    (
        'selectors:[["vault-new-cipher-menu"]],inputs:{canCreateCipher:',
        'selectors:[["vault-new-cipher-menu"]],inputs:{vwImportTarget:"vwImportTarget",canCreateCipher:',
    ),
    (
        'function PA(e,t){var i;if(1&e){const e=r.RV6();r.j41(0,"div")(1,"button",5)',
        'function vwLoginImportItem(e,t){if(1&e){const view=r.RV6();r.j41(0,"button",7),'
        'r.bIt("click",function(){n.eBV(view);const menu=r.XpG(2);'
        'return n.Njj(menu.cipherAdded.emit("vwlogintxt"))}),r.nrm(1,"bit-icon",11),'
        'r.EFF(2," 批量导入登录项"),r.k0s()}}'
        'function PA(e,t){var i;if(1&e){const e=r.RV6();r.j41(0,"div")(1,"button",5)',
    ),
    (
        'r.nVh(13,DA,5,7,"button",6),r.k0s()()',
        'r.nVh(13,DA,5,7,"button",6),r.nVh(14,vwLoginImportItem,3,0,"button",6),r.k0s()()',
    ),
    (
        'r.vxM(t.canCreateCollection()?13:-1)}}class xA',
        'r.vxM(t.canCreateCollection()?13:-1),r.R7$(),r.vxM(t.vwImportTarget?14:-1)}}class xA',
    ),
    # The new conditional owns binding 16. Shift all four two-slot pipe
    # caches so the button label cannot overwrite the active import view.
    ('r.bMT(2,16,t.getButtonLabel())', 'r.bMT(2,17,t.getButtonLabel())'),
    ('r.bMT(3,18,"organizationIsSuspended")', 'r.bMT(3,19,"organizationIsSuspended")'),
    ('r.bMT(5,20,t.getButtonLabel())', 'r.bMT(5,21,t.getButtonLabel())'),
    ('r.bMT(10,22,t.cipherMenuItems$)', 'r.bMT(10,23,t.cipherMenuItems$)'),
    (
        '["fixedWidth","","slot","start",3,"name"]],template:function(e,t){1&e&&(r.nVh(0,QA,5,17,"button",2)(1,PA,14,24,"div")',
        '["fixedWidth","","slot","start",3,"name"],["fixedWidth","","name","bwi-import","slot","start"]],'
        'template:function(e,t){1&e&&(r.nVh(0,QA,5,17,"button",2)(1,PA,15,25,"div")',
    ),
    (
        'E.nVh(6,kG,2,5,"div",4)',
        'E.nVh(6,kG,2,6,"div",4)',
    ),
    (
        '("canCreateCollection",e.canCreateCollections)("disabled",e.isOrganizationSuspended)}}class QG',
        '("canCreateCollection",e.canCreateCollections)("disabled",e.isOrganizationSuspended)'
        '("vwImportTarget",window.VaultwardenEnhancements.collectionImportTarget(e))}}class QG',
    ),
    (
        'addCipher(e){this.onAddCipher.emit(e)}openAddItemDialog()',
        'addCipher(e){if(e==="vwlogintxt")return window.VaultwardenEnhancements.openCollectionImport(this,SM,u._);'
        'this.onAddCipher.emit(e)}openAddItemDialog()',
    ),
    # Reuse the upstream import dialog with a fixed destination and TXT format.
    # Vaultwarden can return a batch-level error without a numbered record.
    (
        'handleServerError(e,t){if(null==e.validationErrors)return new Error(e.message);',
        'handleServerError(e,t){if(null==e.validationErrors)return new Error(e.message);'
        'if(Object.keys(e.validationErrors).some(key=>!/^\\w+\\[\\d+\\]/.test(key)))'
        'return new Error(e.getSingleMessage()||e.message);',
    ),
    (
        'E.JRh(E.bMT(3,8,"importNoun"))',
        'E.JRh(t.data?.vwTarget?"批量导入登录项":E.bMT(3,8,"importNoun"))',
    ),
    (
        'this.DefaultCollectionType=I.it.DefaultUserCollection',
        'this.vwTarget=(0,r.WQX)(vwImportData,{optional:!0})?.vwTarget,'
        'this.vwTarget&&(0,r.WQX)(re.aKT).nativeElement.classList.add("vw-collection-import"),'
        'this.DefaultCollectionType=I.it.DefaultUserCollection',
    ),
    (
        'yield this.importMetadataService.init(),this.setImportOptions()',
        'if(this.vwTarget)return window.VaultwardenEnhancements.setupCollectionImport(this);'
        'yield this.importMetadataService.init(),this.setImportOptions()',
    ),
    (
        're.JRh(re.bMT(7,27,"destination"))',
        're.JRh(t.vwTarget?t.vwTarget.label:re.bMT(7,27,"destination"))',
    ),
    (
        'this.submit=()=>Tt(this,void 0,void 0,function*(){var e;yield this.asyncValidatorsFinished()',
        'this.submit=()=>Tt(this,void 0,void 0,function*(){var e;if(this.vwTarget)return yield '
        'window.VaultwardenEnhancements.importLoginText(this,vwFirstValue);yield this.asyncValidatorsFinished()',
    ),
    (
        're.JRh(re.bMT(33,39,"data"))',
        're.JRh(t.vwTarget?"分组登录项（中文 TXT）":re.bMT(33,39,"data"))',
    ),
    # Under the personal-ownership policy, keep the format picker available
    # when the member's only eligible destination requires TXT.
    (
        'this._importBlockedByPolicy=e,e&&0==t.length&&this.formGroup.disable(),'
        'e&&t.length>0&&this.formGroup.controls.vaultSelector.setValue(t[0].id)',
        'this._importBlockedByPolicy=e,e&&0==t.length&&(this.isFromAC?this.formGroup.disable():'
        'this.formGroup.controls.vaultSelector.setErrors({required:!0})),'
        'e&&t.length>0&&this.formGroup.controls.vaultSelector.setValue(t[0].id)',
    ),
    (
        'this.formGroup.controls.targetSelector.setValue(null),this.formGroup.controls.targetSelector.enable(),'
        'r&&(this.collections$=this.collectionService.decryptedCollections$(e).pipe((0,v.T)(e=>'
        'e.filter(e=>e.organizationId===r&&e.manage)',
        'window.VaultwardenEnhancements.resetImportTarget(this,r,s),this.formGroup.controls.targetSelector.enable(),'
        'r&&(this.collections$=this.collectionService.decryptedCollections$(e).pipe((0,v.T)(e=>'
        'e.filter(e=>window.VaultwardenEnhancements.importDestination(e,s.find(t=>t.id===r),this.formGroup.controls.format.value))',
    ),
    (
        'bitwardenjson:{name:"Bitwarden (json)",featuredImporter:!0',
        'vwlogintxt:{name:"分组登录项（中文 TXT）",featuredImporter:!0,isBrowser:!1,'
        'acceptedFileTypes:["txt"],pasteFormats:["txt"],hasDirectImporter:!1,loaders:[r.a.file]},'
        'bitwardenjson:{name:"Bitwarden (json)",featuredImporter:!0',
    ),
    # Both import entry points use the same textarea. Reserve binding 3
    # for its placeholder and move the two translation caches past it.
    (
        're.JRh(re.bMT(3,3,"selectImportFile")),re.R7$(4),re.JRh(re.bMT(7,5,"orCopyPasteFileContents"))}}'
        'function ci(e,t){if(1&e&&(re.nVh(0,ai,1,1,"import-keeper",14),re.nVh(1,li,9,7))',
        're.JRh(re.bMT(3,4,"selectImportFile")),re.R7$(4),re.JRh(re.bMT(7,6,"orCopyPasteFileContents")),'
        're.R7$(2),re.Y8G("placeholder",window.VaultwardenEnhancements.loginImportPlaceholder(e.format))}}'
        'function ci(e,t){if(1&e&&(re.nVh(0,ai,1,1,"import-keeper",14),re.nVh(1,li,9,8))',
    ),
    (
        'getFormatInstructionTitle(){var e;const t=this.selectedImportOption',
        'getFormatInstructionTitle(){if(this.vwTarget)return '
        '"群组留空时导入当前集合。填写已有子集合的相对路径，例如“数据库/备份”，即可分组导入。";'
        'if(this.format==="vwlogintxt")return '
        '"每条以 [名称] 开头，逐行填写群组、用户名、网址、密码和备注。普通成员可按群组导入已有可写子集合。";'
        'var e;const t=this.selectedImportOption',
    ),
    (
        'if(!(yield this.validateImport()))return;const t=this.isKeeperFormat?',
        'if(!(yield this.validateImport()))return;if(this.format==="vwlogintxt")return '
        'yield window.VaultwardenEnhancements.importLoginText(this,u._);const t=this.isKeeperFormat?',
    ),
    (
        'yield this.importApiService.postImportCiphers(i)',
        'yield window.VaultwardenEnhancements.importPersonal(this,t,e,i,n._)',
    ),
    (
        'yield this.importApiService.postImportOrganizationCiphers(t,r)',
        'yield window.VaultwardenEnhancements.importOrganization(this,t,i,e.collections,r,n._,e)',
    ),
    (
        'this.selectionList.formArray.disabled?t([]):t(e))})}registerOnChange(e)',
        'this.selectionList.formArray.disabled?t([]):t(e))}),'
        'window.VaultwardenEnhancements.registerMemberCollectionSelector(this,(0,r.WQX)(w.aKT).nativeElement)}'
        'ngOnDestroy(){window.VaultwardenEnhancements.unregisterMemberCollectionSelector(this)}registerOnChange(e)',
    ),
    (
        '93817(e,t,i){"use strict";i.d(t,{l:()=>qe});var n=i(15639)',
        '93817(e,t,i){"use strict";i.d(t,{l:()=>qe});var vwCollectionAdmin=i(21571).vE,n=i(15639)',
    ),
    (
        'this.permissionPriority=[y.aF.Manage,y.aF.Edit,y.aF.EditExceptPass,y.aF.View,y.aF.ViewExceptPass]}',
        'this.permissionPriority=[y.aF.Manage,y.aF.Edit,y.aF.EditExceptPass,y.aF.View,y.aF.ViewExceptPass],'
        'this.vwCollectionAdminService=(0,p.WQX)(vwCollectionAdmin)}',
    ),
    (
        'ngOnInit(){return K(this,void 0,void 0,function*(){null!=this.cipher.organizationId&&'
        '(this.organization=this.organizations.find(e=>e.id===this.cipher.organizationId))})}get showArchiveButton()',
        'ngOnInit(){return K(this,void 0,void 0,function*(){null!=this.cipher.organizationId&&'
        '(this.organization=this.organizations.find(e=>e.id===this.cipher.organizationId)),'
        'window.VaultwardenEnhancements.registerCipherRow(this,A._)})}'
        'ngOnDestroy(){window.VaultwardenEnhancements.unregisterCipherRow(this)}get showArchiveButton()',
    ),
    (
        'this.originalCipherView=yield this.addEditFormService.decryptCipher(this.config.originalCipher)',
        '"clone"===this.config.mode&&(this.config.originalCipher='
        'window.VaultwardenEnhancements.cloneSourceWithoutItemAccess(this.config.originalCipher)),'
        'this.originalCipherView=yield this.addEditFormService.decryptCipher(this.config.originalCipher)',
    ),
    (
        '"AllCollections"!==this.activeFilter.collectionId&&null!=this.activeFilter.collectionId?'
        'this.activeFilter.collectionId:null',
        '"AllCollections"!==this.activeFilter.collectionId&&null!=this.activeFilter.collectionId&&'
        '!this.activeFilter.collectionId.startsWith("vw-ancestor:")?this.activeFilter.collectionId:null',
    ),
    (
        '.subscribe(e=>this.router.navigate([],{queryParams:{search:Ui.A.isNullOrEmpty(e)?null:e}',
        '.subscribe(e=>window.VaultwardenEnhancements.searchMatchesInput(e)&&'
        'this.router.navigate([],{queryParams:{search:Ui.A.isNullOrEmpty(e)?null:e}',
    ),
    (
        'a=(0,Ke.z)([o,i,this.currentSearchText$]).pipe((0,h.p)(([e,t])=>null!=e&&null!=t),'
        '(0,Sl.H)(t=>RG(this,[t],void 0,function*([t,i,n]){var r;'
        'const s=null!==(r=yield(0,u._)(this.cipherService.failedToDecryptCiphers$(e)))&&void 0!==r?r:[],'
        'o=(0,Bh.Jpj)(i),a=[...s,...t];if(yield this.searchService.isSearchable(n)){'
        'return(yield this.searchService.searchCiphers(e,null,n,a)).filter(o)}return a.filter(o)}))',
        'a=(0,Ke.z)([o,i,this.currentSearchText$,r,this.accountService.activeAccount$]).pipe('
        '(0,h.p)(([e,t])=>null!=e&&null!=t),'
        '(0,Le.n)(([t,i,n,r,s])=>null!=s&&s.id===e?'
        'window.VaultwardenEnhancements.searchVaultCiphers(this,e,t,i,n,r,Bh.Jpj,u._):Promise.resolve([]))',
    ),
    (
        'l=(0,Ke.z)([r,i,this.currentSearchText$]).pipe((0,h.p)(([e,t])=>null!=e&&null!=t),'
        '(0,Sl.H)(e=>RG(this,[e],void 0,function*([e,t,i]){var n;if(void 0===t.collectionId||'
        't.collectionId===hc.I_)return[];let r=[];if(void 0!==t.organizationId&&'
        't.collectionId===Bh.u8Z)r=e.filter(e=>e.node.organizationId===t.organizationId);'
        'else if(t.collectionId===Bh.u8Z)r=e;else{const i=sG.F.getTreeNodeObjectFromList(e,t.collectionId);'
        'r=null!==(n=null==i?void 0:i.children)&&void 0!==n?n:[]}if(yield this.searchService.isSearchable(i)){'
        'const e=(0,nG.eO)(r);return this.searchPipe.transform(e,i,e=>e.name,e=>e.id)}return r.map(e=>e.node)}))',
        'l=(0,Ke.z)([r,i,this.currentSearchText$,this.accountService.activeAccount$]).pipe('
        '(0,h.p)(([e,t])=>null!=e&&null!=t),(0,g.T)(([t,i,n,r])=>r?.id===e?'
        'window.VaultwardenEnhancements.searchVaultCollections(t,i,n):[])',
    ),
]


def patch_lazy_bundle(original, asset):
    spec = ORIGINAL_LAZY_ASSETS[asset]
    patched = original
    for before, after in spec["patches"]:
        if patched.count(before.encode()) != 1:
            raise ValueError("Expected one supported lazy web-vault hook: " + before[:60])
        patched = patched.replace(before.encode(), after.encode(), 1)
    return patched


def patch_bundle(original, local_dev=False, lazy_assets=None):
    patched = original
    for before, after in ENHANCEMENT_PATCHES + (LOCAL_PATCHES if local_dev else []):
        if patched.count(before.encode()) != 1:
            raise ValueError("Expected one supported web-vault hook: " + before[:60])
        patched = patched.replace(before.encode(), after.encode(), 1)
    for original_name, generated_name in (lazy_assets or {}).items():
        # Webpack stores the chunk content hash in the main bundle's filename map.
        # Replace only the hash, preserving the numeric chunk id and extension.
        original_hash = original_name.removesuffix(".js").split(".")[1].encode()
        generated_hash = generated_name.removesuffix(".js").split(".")[1].encode()
        hook = b'"' + original_hash + b'"'
        replacement = b'"' + generated_hash + b'"'
        if patched.count(hook) != 1:
            raise ValueError("Expected one lazy chunk filename hook: " + original_name)
        patched = patched.replace(hook, replacement, 1)
    return patched
