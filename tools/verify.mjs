import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import vm from "node:vm";

const root = new URL("../", import.meta.url);
const read = name => readFileSync(new URL(name,root),"utf8").replace(/^\uFEFF/u,"");
const parse = name => JSON.parse(read(name));
const catalogRoot = "locales/zh-CN/";
const folders = Object.fromEntries([
  ["ui","ui and others"],["stages","stages"],["items","items"],["equipment","equipment"],
  ["garden","garden"],["archive","archive"],["story-meta","story-meta"],["flower-memory","flower-memory"],
  ["skills","skills"],["characters","characters"],["voice-subtitles","voice-subtitles"],
].map(([key,dir]) => [
  key,{json:Object.fromEntries(readdirSync(new URL(catalogRoot+dir+"/",root)).filter(name=>name.endsWith(".json")).map(name=>[name,parse(catalogRoot+dir+"/"+name)]))},
]));
for (const dir of ["character story","main and event story"]) {
  folders[dir] = readdirSync(new URL(catalogRoot+dir+"/",root)).filter(name=>name.endsWith(".bin"));
}
const baseline = parse("tools/baseline-inventory.json");
// Migrated stories revised for approved terminology (forest name, 执务室, 弗拉斯贝格 & roster character names).
const revisedStories = new Map([
  ["locales/zh-CN/character story/05753d8ff1bc6fe27cffb7efc15a7157.bin", { size: 4010, sha256: "fa5b55399add9abd1b71ccce4e1cab687bf4041c2ab1aa9d4b039e018bd6f618" }],
  ["locales/zh-CN/character story/0977d08a5b2aa6e82d7e80e0a0008b9e.bin", { size: 3770, sha256: "7a41a673f87313c3d7a2964c2bb68625a16eb792f526db1e73af126b33e0ffa7" }],
  ["locales/zh-CN/character story/0dbd9caeb82c884e093a836021a10a4a.bin", { size: 4236, sha256: "ffb3e4b5ed85e1831a277843238a9bbac95c1e3f79661b618d418d192f22c1f6" }],
  ["locales/zh-CN/character story/0eed5b52486c8e41b577f04c1d47784e.bin", { size: 2739, sha256: "0f33048501c4e6a1bb5f44645b14012593ceb1e11f92a3a5df8d082e11f2524b" }],
  ["locales/zh-CN/character story/13069d8f47e7fc77ca203b8da7100bca.bin", { size: 4192, sha256: "52d4c5e8b0d1cc8296485ca2dfac8fc4a269c0bdec99af2525732ec9f62fc72e" }],
  ["locales/zh-CN/character story/148dc779a65f269349b3f1212955a79e.bin", { size: 3975, sha256: "4b661ad546b4b5c910328ffae6536af55065c2ae76f5313d41371c90a196fecf" }],
  ["locales/zh-CN/character story/1675f3233a30922d857191323fd0927f.bin", { size: 522, sha256: "d45ee2e6e1ec441e0c0d5c97ddc9f813d743d7156e2f0a618924365f078a0061" }],
  ["locales/zh-CN/character story/19125556e246869c626f563f98750533.bin", { size: 2856, sha256: "120a23223e4b2d5271abf197ebb2ce99b1fa85265cf7f004c4d4d5af795799bd" }],
  ["locales/zh-CN/character story/1be5bf50b294fe1a19d7c8834b618967.bin", { size: 3176, sha256: "fee330e02819cd67847b44369158bd7ea7d5b151d51edc195ead6ff0c9537a5d" }],
  ["locales/zh-CN/character story/212894f7b0b4f8b4c636322ccb8e91f5.bin", { size: 2199, sha256: "e32370102e6a330fe7c59ad512b1c1dea994b962355251aaabecc5397ce361e7" }],
  ["locales/zh-CN/character story/22103432262b795d822a27f450d2ad30.bin", { size: 3633, sha256: "26bbe5626a33c3ce764b429dbc9d85a0178074d3cdc99687843354c7872c98ef" }],
  ["locales/zh-CN/character story/22304378438c4dba90d7526bad65e3cb.bin", { size: 2607, sha256: "588c966cb936d5a44f4a0508d007f0fc0b224107eb3643b47931980bd14f5931" }],
  ["locales/zh-CN/character story/228cfd917dd9a44e6481743181404f9d.bin", { size: 3304, sha256: "dcc56dba472d6ff6797e65d5d466f894ea6a8087a9ec9a584aed0e4cab674a59" }],
  ["locales/zh-CN/character story/253112ad15559221740490fe5f128978.bin", { size: 4507, sha256: "efc03ed4db86e0f6c7239f3addbdd70041dbcc4f5ee268f64ea98f01d672bd27" }],
  ["locales/zh-CN/character story/2817df01447fed983cac41f6e3df9aa1.bin", { size: 5011, sha256: "73d32253394ae547cfaa0f859c5699f65b583f010105735996c4814dd765b886" }],
  ["locales/zh-CN/character story/2b4717c65d831ad2db7b3beb2367ace1.bin", { size: 3945, sha256: "e4c19cd44727bd7880f7ef3498d958a911ee148ea9b56925aa68b208fd6a2d44" }],
  ["locales/zh-CN/character story/2c12ef1c2bad2e1936183e4aa7f6b81a.bin", { size: 4278, sha256: "ffb80e856403b03362283d7048c37d66f7c28cdb18294f223c2673050707c332" }],
  ["locales/zh-CN/character story/2eb82abe17e8c1f04113ceb12ac80673.bin", { size: 3322, sha256: "5ca64060551f59bd3197745bcb535be982491d1a414a70c49f00db37cee05df6" }],
  ["locales/zh-CN/character story/30a59debf4f712d06878224fd2d7693e.bin", { size: 4167, sha256: "3ab4a312775cdceacffed2ec5691b4e35c7d537ea00c98d68a77d67b7428f7d5" }],
  ["locales/zh-CN/character story/325c288f270660f6185ae31437d02282.bin", { size: 2708, sha256: "d95cf332803b92a90054aae30897329cc3381aa56ce5e5d6d1f3d9771dc9e2ca" }],
  ["locales/zh-CN/character story/34d30cd7245cc2a80d2998014c22c975.bin", { size: 3883, sha256: "23c4f26ac9a4edba8cd7e2ae5996817489463083d18b353045bf79bf0485858f" }],
  ["locales/zh-CN/character story/3874e5f81960634804122141391aa853.bin", { size: 2454, sha256: "faa03c2aa01e0dd0cf6cc3ab95dcfe035851d3acebbdc2295f0e60b6e653c01e" }],
  ["locales/zh-CN/character story/38fdfb03020368da284a00d4dd9bc7a5.bin", { size: 2411, sha256: "b15882f36a11c618137163ab4090aa90ee872811d0bd8be45d008608a0dfa904" }],
  ["locales/zh-CN/character story/39a8d8972ce188614311d9ee85e5d37d.bin", { size: 4389, sha256: "9fe5fce912c65e4fd42be273dc805cef473fe9dc419be2e76df3c0a522f4fc8e" }],
  ["locales/zh-CN/character story/3a3a7d86fb3bbeeb9f7ea9719c006074.bin", { size: 4167, sha256: "3ab4a312775cdceacffed2ec5691b4e35c7d537ea00c98d68a77d67b7428f7d5" }],
  ["locales/zh-CN/character story/3a7f9a459560ab894b6157b3c05e0591.bin", { size: 4749, sha256: "7bf487c11de2a621783cb11a3242ee18dacabc270b42e9469b1fcc18b8afce4f" }],
  ["locales/zh-CN/character story/3c52f80ba1da0ddbc1e3ab914047f8c6.bin", { size: 2235, sha256: "772df4bcde94a3aa8f49fef8311f4ad9ed374f3abd433e7bd9fbcb6de05c92cb" }],
  ["locales/zh-CN/character story/40ec4be3ee7385be029420e0dcc8f900.bin", { size: 4148, sha256: "9714173b810e05ba6462365e40314f69f1975f0fe122b53eed7019a3288a1f76" }],
  ["locales/zh-CN/character story/430b158819b981e4378f1f14795ea072.bin", { size: 3913, sha256: "42a808fe3156f9caa599510a7bc50ffed58eeecd20cc5391027c7e6173a9b020" }],
  ["locales/zh-CN/character story/4989f89b5069707e330b9c943f4fec39.bin", { size: 2742, sha256: "14c5ca3f632217a4dbb64e90e7b107c277e56a6d7baa4de11bcf14346dbb310c" }],
  ["locales/zh-CN/character story/4d218e7d25fb9706e702b7c498bc5b03.bin", { size: 4536, sha256: "250e9f1695181ecbf6600b46a2a7ff09d2848e6ff99dd100bf06f8560f5c2771" }],
  ["locales/zh-CN/character story/520512fa55c42a2b66129082dac1ce07.bin", { size: 2030, sha256: "0813dd88ac80e1eb355911828880fb0f5ed4eb64c870a28f35b2b4495d629fa8" }],
  ["locales/zh-CN/character story/531c37ff266c8f20f205a576d1f2e23b.bin", { size: 4408, sha256: "56f7b2ee55610e63afee24f3f8ac6e7356fa5d94b163467f585dda9784b546a7" }],
  ["locales/zh-CN/character story/53d7d59cbf35156fa897d1c211e4f4e2.bin", { size: 3171, sha256: "a0581dccadcc77b994b6dcf3d0f49d43681bc84acd600095811572c890e2f0cc" }],
  ["locales/zh-CN/character story/553f55bf192e64024b98fe14f0280a32.bin", { size: 2335, sha256: "1084bc75db7b46fd4e7b19afdeeafde578d4d474a6ba4f15ec9eebe43d4c5b45" }],
  ["locales/zh-CN/character story/58f78ad40a234c0bfa88d955219f995e.bin", { size: 2574, sha256: "39548cf2c9ea4181c2e16192df18d811fdbd629efabbd7aab37d8b6aec47974c" }],
  ["locales/zh-CN/character story/5a22830f8cd7eba13c357b60c783c003.bin", { size: 2677, sha256: "bcf5710c3a74ab5cde4bcc3f066bdebdb22ee5581a1716b36ba96380790ca17d" }],
  ["locales/zh-CN/character story/5c5d624e2907aacd352e3016c601dbbd.bin", { size: 4990, sha256: "6f6d3c3680d22acf3bfd3a0a8df88f967562305670613919f73450d4946a0779" }],
  ["locales/zh-CN/character story/5e47fa0214e8b604f5b8f3fbac361cae.bin", { size: 3597, sha256: "7566b03b99b491de81620d26d493bdcabbd1917d6bb3919ac2c47943647df03b" }],
  ["locales/zh-CN/character story/5ef29595c4a30df5fb52287d9f47abc8.bin", { size: 3572, sha256: "d6febad331df508d6ece7314a61fa00bfb183fd20db7f3af8eab6774039e5e32" }],
  ["locales/zh-CN/character story/637fd7fd877b71ebc7313dfcab8e61e9.bin", { size: 3855, sha256: "c3cad5da63faddff597f7fc075c5ce9e13e9496f1cc62a6261ace981e3d06c6f" }],
  ["locales/zh-CN/character story/63f3ff112156474a4eab53858a9cd1ab.bin", { size: 3826, sha256: "501b42122f1d5b57a087bff73921f857106dd034091000d176a8328747418aab" }],
  ["locales/zh-CN/character story/64a7d84fd3f8f40e5861547a7ba1456c.bin", { size: 2566, sha256: "3a2f65fb484664cc3bc5b9f2e8455636ac12112daa89c42effca69222de96570" }],
  ["locales/zh-CN/character story/65e12ff501e628d1c80cecef10551cf3.bin", { size: 2572, sha256: "5361cf65b093268197a39cac824580a57346456086a6095ea9f3f3b6bd2a8a94" }],
  ["locales/zh-CN/character story/6df451010836ab2d589943b80cca1e95.bin", { size: 3481, sha256: "a0454fa0c522ca57caa637e8d63d6609e8da6f2d5ccfdb9f66d85024536810e4" }],
  ["locales/zh-CN/character story/6ed67ada01e072babd7e9f6e168d0a2e.bin", { size: 1832, sha256: "57bb24ac565eb8a3052c4b0ae9b75e3c7453d2a9479892f279ac76a68def69d1" }],
  ["locales/zh-CN/character story/6fb9fee86b9f86358cf153010cc666cd.bin", { size: 4047, sha256: "4521ece5c84ad5860025f1ad312461614654335aa1ddc522a9a5955505cd6b86" }],
  ["locales/zh-CN/character story/772fed319ac4acc778732e912ceeb17e.bin", { size: 2703, sha256: "c3cdb1ff76e5efec923d601c216d3611fa5b49d2ffd184e98e161995a115a8a2" }],
  ["locales/zh-CN/character story/7bde93c12111f2b6c9891ecab0b35447.bin", { size: 4188, sha256: "5a233e316b37e021683a8e99ddb1fe22e66d2d8075917c86d7b5113a8f6e5fd5" }],
  ["locales/zh-CN/character story/7f6d588065c6a6bfc09b8054b772ec16.bin", { size: 4359, sha256: "3b0da66a69ec0bcfc4d2244bb7ba16327599e85831d28b4e0b8e7d9c7fc0a88b" }],
  ["locales/zh-CN/character story/80ab4bd6c00a2d45ea5090195a1aacf2.bin", { size: 5925, sha256: "f7e1571755d30a419fc1eb323865d71f881e677d0f1836b4d164a631c38bd5f8" }],
  ["locales/zh-CN/character story/816024d9542c4a17c5096f0c0fd5ebf8.bin", { size: 2531, sha256: "120548f9261e5829441b348f21e650fb0852b90b2d65fcca6cb1ad939d590406" }],
  ["locales/zh-CN/character story/81fe043bbc89af1c2a4a823bc3ba7c7b.bin", { size: 4003, sha256: "852bdefdd10259c4d66706bc5c968ad1dcffd031a85248b2363f4a89134ba710" }],
  ["locales/zh-CN/character story/8419dc87023622d02d5e0987999adba7.bin", { size: 1853, sha256: "9c7fc33a7aa5e684fe0b93953155cc2f6be60323d6a88f7e5bd1c897efeb292f" }],
  ["locales/zh-CN/character story/867e42cdf9f5c12f34b42fac03e3d99c.bin", { size: 2830, sha256: "84b1104d268b6e157bba49fc55789a7cd1eaa734907d1b9239608d852b0e262c" }],
  ["locales/zh-CN/character story/87a4e2e1101ca914f15b767a52464f80.bin", { size: 3507, sha256: "915e47498586dd85ccca5f19b4bca0c859a5526fdf23c0af6bddb287e3e3cf6c" }],
  ["locales/zh-CN/character story/8d43e216d64ca046dd1fa9bd7a33ce91.bin", { size: 1612, sha256: "ebc9d3770c4bd57502bfa5841d88d91b78c4efb009e18392856376c0bdfdc2ae" }],
  ["locales/zh-CN/character story/8e163f6452d6b2d11b610a20780f09b3.bin", { size: 2650, sha256: "7e4c6df24950f731ee8a5e15b8a6aca12d533f6ecb711db852eee80069674948" }],
  ["locales/zh-CN/character story/9079b46480d07ef98a4e01392801772c.bin", { size: 2531, sha256: "dd3be1272bea1d873f369ddfe445f088647786db6a4821940b458debcd95a4a1" }],
  ["locales/zh-CN/character story/923d2420e21077d7abe2033a01822681.bin", { size: 3724, sha256: "3534adcfe93e020bf0ec36a4e390b8f7c6da9fb12effac08d604cc5cbbe68c99" }],
  ["locales/zh-CN/character story/95452a58ec8e7af04e42a36a267de2a9.bin", { size: 1531, sha256: "ddd66d9c027d605d9b78fa74aa21ba4bcfb5d1aba3e6a9be0b664c8bc7e8a9b0" }],
  ["locales/zh-CN/character story/9a9163cec34b5f719e132e80c44ce45b.bin", { size: 4527, sha256: "721690c5f365155b0cac2d4d83a2df28b6c532a5aaa25417b4e6c8124d74911a" }],
  ["locales/zh-CN/character story/9afe69a11ce83a6dce592762bef7d5c8.bin", { size: 1793, sha256: "4f95220995dc2fcaa7dda16fa483cdcc9a74d57b0ba57f6b06693148d0bfec9f" }],
  ["locales/zh-CN/character story/9b61e38fe915efbe7300c7be88077cf2.bin", { size: 2681, sha256: "01a8243a2edd366e4c03e68c32965f3ca68710b9b9ac245d038bace12fc71cc7" }],
  ["locales/zh-CN/character story/9b75ce25fc0c0c1a98bc29cc49dbb3e9.bin", { size: 3869, sha256: "9047ba3ef422caf5d84b45bb25fa334a7c5e95d9fed719a2f2dfa4268a426ee1" }],
  ["locales/zh-CN/character story/a0d43ee39973bdfa5baf03e55ca20b75.bin", { size: 2189, sha256: "830c8b5b8ddf904d28fd8417de0086bd16cd17b0a3ae258e6b8ae2a499146029" }],
  ["locales/zh-CN/character story/a30277c9383935a26a80ac920233e562.bin", { size: 2265, sha256: "1140466658821fb2655cbd14359f318d042cfe3cbd7d87bdbe0f7f416c6be7e2" }],
  ["locales/zh-CN/character story/a9e4da2995b0b3937ec295aa8cf15b9e.bin", { size: 3084, sha256: "25da67515cb56cfe37e0701344b36269bf3c3d5cdd6d23ab8d27649220941abf" }],
  ["locales/zh-CN/character story/aa6a51bf96d86290b507e0e53a9a23dd.bin", { size: 2252, sha256: "0fbf8b4bf4c5e35bcbcebf00f1b0eb2b03674d607639790dec9716ad4a6865cc" }],
  ["locales/zh-CN/character story/aca79063a01f323afce695a27c8bf434.bin", { size: 3050, sha256: "09704d254d1c3c1654fa06ffbf186cdbadf158aa966c949e761b74c466dcc127" }],
  ["locales/zh-CN/character story/acc604afb397da41a57fd336d18b616d.bin", { size: 4003, sha256: "1291ac36b16b44f1013a9ce00462af8fbb23b9e4a1cd2128ef6e7c381b011325" }],
  ["locales/zh-CN/character story/ad0f097e575b10cb6610ebfc4add9d9f.bin", { size: 4012, sha256: "d62b7217caa348c1fec95f895aa13dcc36e42d67efdf66d916ec20ba5118c498" }],
  ["locales/zh-CN/character story/b41daa32a0090148f9de80d8197cd0c0.bin", { size: 2720, sha256: "2faaee8a9a32fbe8b08e0ec941611e13c1a832a169b915a62f199e1d028c48cd" }],
  ["locales/zh-CN/character story/b564d19a22c825f0aea6049a7cb7d067.bin", { size: 2308, sha256: "a6982fff03a5a62bcbda33fba3ca6713816573512ed419b8d2b316db28a3cb58" }],
  ["locales/zh-CN/character story/b7fb43d3b6aeb345625f66fc66f3a4f0.bin", { size: 2506, sha256: "857e8e0be28b6285e7001b6093258589bf2f1b153737c94ac62551b39339c7a7" }],
  ["locales/zh-CN/character story/b87d14b7be23d970ad221ce0bae84445.bin", { size: 4307, sha256: "fb0399fb728ffc4b772302d53a37315dccb86741e23ab5b5d85704b863505599" }],
  ["locales/zh-CN/character story/bedc253b8ad33fd056a5296fe15e0e6d.bin", { size: 4074, sha256: "fd0c590c8df83ad60237ccd58c0f23e30b47e4308b72d1fd4ac2fb374b95b823" }],
  ["locales/zh-CN/character story/c3f2bb2f8a2320391f70722acc2aa747.bin", { size: 2453, sha256: "5276dcc8d80ab115ffd0038b40d909609b549d0dedd28fb5bc9d9b4b7a1ae454" }],
  ["locales/zh-CN/character story/c7ae5b37e9c12ea5a9ffceeac5c7efbc.bin", { size: 4005, sha256: "2b1ddab2703a8a76572ef1871a225581c9b4030de645f05b4565384b761b2565" }],
  ["locales/zh-CN/character story/d204a0822e5fc5a16d8448ac96e9cec7.bin", { size: 3922, sha256: "9801243da044be98abfaf9843c365a7a2247a74c8cc0ab733b6b9512f826682b" }],
  ["locales/zh-CN/character story/d984951af56d0c5e071b00171e003b5e.bin", { size: 2565, sha256: "3450520ba8d8536942422532ccdf47ece3ebc0dbe64eb59c6f8a1f9bbedcfad7" }],
  ["locales/zh-CN/character story/da621a86176b6a0815bddd1745374b97.bin", { size: 2931, sha256: "3bb30190d269183e44bd37257f24af321ce36edf8c5a863fd2458b4a5ac6f0e5" }],
  ["locales/zh-CN/character story/de6b180b041805655635d2cf22ec538d.bin", { size: 2185, sha256: "d6261ee00d6ceba6e6079598c904415f42cc2f50d09bf373b5268bfc0d6b4e63" }],
  ["locales/zh-CN/character story/ded9bf661a685048cc852721c93187aa.bin", { size: 498, sha256: "0da37c78bb665197e95ccf9e026ecbabd349d41c65f0b197a28df45eed2a8c7e" }],
  ["locales/zh-CN/character story/e2862203cd80d1a19bbd9d576d409e7e.bin", { size: 2685, sha256: "9b3256051f6528f139d138ee5c57f0b0ff0c511a231ea18ba02f2c4647245b97" }],
  ["locales/zh-CN/character story/e2cc47807935dd9a037b123aa6525754.bin", { size: 2459, sha256: "6c4333c9ed9ce4ec44381eba3cb4e4ea891d78833fafa80849c853b47733d29d" }],
  ["locales/zh-CN/character story/e655728c116475f48347aceaa8f230d2.bin", { size: 2641, sha256: "8f761e5e84fd403ef5d1525e43752bf98d2afb34cf3fd5ec68ff54f138a7dbaa" }],
  ["locales/zh-CN/character story/ea9a2c8c8dddd36ba2ed9905099219f8.bin", { size: 4690, sha256: "95574ebdca99670bea00d0feda5c81f3b3962d858f14cb4589b4568bf8d63f8c" }],
  ["locales/zh-CN/character story/eab3536d24bd18bf1beb450bab50f004.bin", { size: 2413, sha256: "0a3d8c435877ff115a05aedf09541f4c6afcef074590932ea7d231218ece9d82" }],
  ["locales/zh-CN/character story/ec7cbebd61ea2f847061a09e98797570.bin", { size: 3880, sha256: "bdaaf19f062e717b5b1bab7eab7fdfe933c183c05b285be4eb5094995ff3cc60" }],
  ["locales/zh-CN/character story/ed2a88d018a3ddf4e21a592579659f95.bin", { size: 4792, sha256: "992b09babc09630543cbdc84fb837e6eb86d5f149cbb004a464517daa1f8712c" }],
  ["locales/zh-CN/character story/f02609ddfee55ad2c67e1ed3ad070c7f.bin", { size: 4167, sha256: "3ab4a312775cdceacffed2ec5691b4e35c7d537ea00c98d68a77d67b7428f7d5" }],
  ["locales/zh-CN/character story/f9557ce539f42cefa9e0dc8bfca41c2e.bin", { size: 3166, sha256: "b4a6b1c296c277c82f60f765d8344e74503b747d190f9b870dfb0d0e4056ecc3" }],
  ["locales/zh-CN/character story/fa2bf7d857837dc94c2e65c1852c2c8f.bin", { size: 2040, sha256: "dd52fc0a868a0cc2d5b4334fa731103a4d5a06b7c7261373c06470f0b5f4fa22" }],
  ["locales/zh-CN/character story/fcb6b73f8e23d1763b8a41845dcfd3fe.bin", { size: 3709, sha256: "d714765cc99d5b9ca29fdc58dfc3766376d3460a6cb2573bf1c259ac3727509f" }],
  ["locales/zh-CN/character story/fd3beb8d2f2e2aa2eac2ddc88940ceff.bin", { size: 2088, sha256: "567943cab3525e629f10f3b70b46672688eb00bfc0942333aaf353b20ecc4bf9" }]
]);
for (const file of baseline.files.filter(file=>file.path.endsWith(".bin"))) {
  const bytes = readFileSync(new URL(file.path,root));
  const expected = revisedStories.get(file.path) ?? file;
  assert.equal(bytes.length,expected.size,file.path);
  assert.equal(createHash("sha256").update(bytes).digest("hex"),expected.sha256,file.path);
}
assert.equal(baseline.files.filter(file=>file.path.endsWith(".json")).length,87);
assert.equal(baseline.files.filter(file=>file.path.endsWith(".bin")).length,241);

let rules = [];
let failUpdate = false;
let writes = 0;
const dnr = {
  getDynamicRules: async () => rules,
  updateDynamicRules: async ({removeRuleIds,addRules}) => {
    writes++;
    if (failUpdate) throw new Error("simulated Edge update rejection");
    rules = [...rules.filter(rule=>!removeRuleIds.includes(rule.id)), ...addRules];
  },
};
const warnings = [];
const background = vm.createContext({console:{...console,warn:(...args)=>warnings.push(args)},chrome:{runtime:{onMessage:{addListener(){}}},declarativeNetRequest:dnr}});
vm.runInContext(read("background.js"),background,{filename:"background.js"});
const catalog = background.buildCatalog(folders);
for (const {voices} of Object.values(folders["voice-subtitles"].json)) {
  for (const [key, line] of Object.entries(voices)) assert.equal(catalog.voiceSubtitles[key], line.zhCN);
}
const additionalFourPanelIds = new Set([103501001, 145101001]);
const additionalFourPanelCount = catalog.characters.filter(({ masterCharacterIds }) =>
  masterCharacterIds?.some(id => additionalFourPanelIds.has(id))).length;
const anemoneProfiles = catalog.characters.filter(({ baseName }) => baseName === "アネモネ");
assert.equal(anemoneProfiles.filter(({ skinNames }) => !skinNames).length, 12);
assert.equal(anemoneProfiles.filter(({ skinNames }) => skinNames).length, 8);
assert.equal(new Set(anemoneProfiles.flatMap(({ masterCharacterIds }) => masterCharacterIds)).size, 48);
const nemunokiProfiles = catalog.characters.filter(({ baseName }) => baseName === "ネムノキ");
assert.equal(nemunokiProfiles.filter(({ skinNames }) => !skinNames).length, 11);
assert.equal(nemunokiProfiles.filter(({ skinNames }) => skinNames).length, 7);
assert.equal(new Set(nemunokiProfiles.flatMap(({ masterCharacterIds }) => masterCharacterIds)).size, 40);
const ancientKnightNames = new Set(["タケ", "ヒャクニチソウ", "スイカズラ", "コルベット"]);
const ancientKnightProfiles = catalog.characters.filter(({ baseName }) => ancientKnightNames.has(baseName));
assert.equal(ancientKnightProfiles.filter(({ skinNames }) => !skinNames).length, 17);
assert.equal(ancientKnightProfiles.filter(({ skinNames }) => skinNames).length, 2);
assert.equal(new Set(ancientKnightProfiles.flatMap(({ masterCharacterIds }) => masterCharacterIds)).size, 53);
assert.equal(ancientKnightProfiles.flatMap(({ loginBonusEntries }) => Object.keys(loginBonusEntries ?? {})).length, 20);
const cattleyaProfiles = catalog.characters.filter(({ baseName }) => baseName === "カトレア");
assert.equal(cattleyaProfiles.filter(({ skinNames }) => !skinNames).length, 8);
assert.equal(cattleyaProfiles.filter(({ skinNames }) => skinNames).length, 5);
assert.equal(new Set(cattleyaProfiles.flatMap(({ masterCharacterIds }) => masterCharacterIds)).size, 30);
assert.equal(cattleyaProfiles.flatMap(({ loginBonusEntries }) => Object.keys(loginBonusEntries ?? {})).length, 11);
const shirotaegikuProfiles = catalog.characters.filter(({ baseName }) => baseName === "シロタエギク");
assert.equal(shirotaegikuProfiles.filter(({ skinNames }) => !skinNames).length, 7);
assert.equal(shirotaegikuProfiles.filter(({ skinNames }) => skinNames).length, 4);
assert.equal(new Set(shirotaegikuProfiles.flatMap(({ masterCharacterIds }) => masterCharacterIds)).size, 25);
assert.equal(shirotaegikuProfiles.flatMap(({ loginBonusEntries }) => Object.keys(loginBonusEntries ?? {})).length, 8);
const cyclamenProfiles = catalog.characters.filter(({ baseName }) => baseName === "シクラメン");
assert.equal(cyclamenProfiles.filter(({ skinNames }) => !skinNames).length, 7);
assert.equal(cyclamenProfiles.filter(({ skinNames }) => skinNames).length, 5);
assert.equal(new Set(cyclamenProfiles.flatMap(({ masterCharacterIds }) => masterCharacterIds)).size, 29);
assert.equal(cyclamenProfiles.flatMap(({ loginBonusEntries }) => Object.keys(loginBonusEntries ?? {})).length, 10);
const higanbanaProfiles = catalog.characters.filter(({ baseName }) => baseName === "ヒガンバナ");
assert.equal(higanbanaProfiles.filter(({ skinNames }) => !skinNames).length, 6);
assert.equal(higanbanaProfiles.filter(({ skinNames }) => skinNames).length, 1);
assert.equal(new Set(higanbanaProfiles.flatMap(({ masterCharacterIds }) => masterCharacterIds)).size, 19);
assert.equal(higanbanaProfiles.flatMap(({ loginBonusEntries }) => Object.keys(loginBonusEntries ?? {})).length, 7);
const enoteraProfiles = catalog.characters.filter(({ baseName }) => baseName === "エノテラ");
assert.equal(enoteraProfiles.filter(({ skinNames }) => !skinNames).length, 9);
assert.equal(enoteraProfiles.filter(({ skinNames }) => skinNames).length, 6);
assert.equal(new Set(enoteraProfiles.flatMap(({ masterCharacterIds }) => masterCharacterIds)).size, 36);
assert.equal(enoteraProfiles.flatMap(({ loginBonusEntries }) => Object.keys(loginBonusEntries ?? {})).length, 13);
const manryouProfiles = catalog.characters.filter(({ baseName }) => baseName === "マンリョウ");
const snowdropProfiles = catalog.characters.filter(({ baseName }) => baseName === "スノードロップ");
const lavenderProfiles = catalog.characters.filter(({ baseName }) => baseName === "ラベンダー");
const serruriaProfiles = catalog.characters.filter(({ baseName }) => baseName === "セルリア");
const oshiroibanaProfiles = catalog.characters.filter(({ baseName }) => baseName === "オシロイバナ");
const sankakusabotenProfiles = catalog.characters.filter(({ baseName }) => baseName === "サンカクサボテン");
const sabotenProfiles = catalog.characters.filter(({ baseName }) => baseName === "サボテン");
const isogikuProfiles = catalog.characters.filter(({ baseName }) => baseName === "イソギク");
const alstroemeriaProfiles = catalog.characters.filter(({ baseName }) => baseName === "アルストロメリア");
const kitsunenobotanProfiles = catalog.characters.filter(({ baseName }) => baseName === "キツネノボタン");
const saffronProfiles = catalog.characters.filter(({ baseName }) => baseName === "サフラン");
const heleniumProfiles = catalog.characters.filter(({ baseName }) => baseName === "ヘレニウム");
const ipheionProfiles = catalog.characters.filter(({ baseName }) => baseName === "イフェイオン");
const oncidiumProfiles = catalog.characters.filter(({ baseName }) => baseName === "オンシジューム");
const chocolateCosmosProfiles = catalog.characters.filter(({ baseName }) => baseName === "チョコレートコスモス");
const hototogisuProfiles = catalog.characters.filter(({ baseName }) => baseName === "ホトトギス");
const koonitabirakoProfiles = catalog.characters.filter(({ baseName }) => baseName === "コオニタビラコ");
const hinasouProfiles = catalog.characters.filter(({ baseName }) => baseName === "ヒナソウ");
const sigillariaProfiles = catalog.characters.filter(({ baseName }) => baseName === "シギラリア");
const mintProfiles = catalog.characters.filter(({ baseName }) => baseName === "ミント");
const blueLotusProfiles = catalog.characters.filter(({ baseName }) => baseName === "ブルーロータス");
const hatsuyukisouProfiles = catalog.characters.filter(({ baseName }) => baseName === "ハツユキソウ");
const hanamomoProfiles = catalog.characters.filter(({ baseName }) => baseName === "ハナモモ");
const meconopsisProfiles = catalog.characters.filter(({ baseName }) => baseName === "メコノプシス");
const yukiyanagiProfiles = catalog.characters.filter(({ baseName }) => baseName === "ユキヤナギ");
const sangobanaProfiles = catalog.characters.filter(({ baseName }) => baseName === "サンゴバナ");
const kurumiProfiles = catalog.characters.filter(({ baseName }) => baseName === "クルミ");
const onamomiProfiles = catalog.characters.filter(({ baseName }) => baseName === "オナモミ");
const hagiProfiles = catalog.characters.filter(({ baseName }) => baseName === "ハギ");
const kukoProfiles = catalog.characters.filter(({ baseName }) => baseName === "クコ");
const hennaProfiles = catalog.characters.filter(({ baseName }) => baseName === "ヘナ");
const sakuraProfiles = catalog.characters.filter(({ baseName }) => baseName === "サクラ");
const suirenProfiles = catalog.characters.filter(({ baseName }) => baseName === "スイレン");
const waremokouProfiles = catalog.characters.filter(({ baseName }) => baseName === "ワレモコウ");
const apricotProfiles = catalog.characters.filter(({ baseName }) => baseName === "アプリコット");
const tsutsujiProfiles = catalog.characters.filter(({ baseName }) => baseName === "ツツジ");
const shuumeigikuProfiles = catalog.characters.filter(({ baseName }) => baseName === "シュウメイギク");
const plumeriaProfiles = catalog.characters.filter(({ baseName }) => baseName === "プルメリア");
const enishidaProfiles = catalog.characters.filter(({ baseName }) => baseName === "エニシダ");
const ganraikouProfiles = catalog.characters.filter(({ baseName }) => baseName === "ガンライコウ");
const stargrassProfiles = catalog.characters.filter(({ baseName }) => baseName === "スターグラス");
const taccaProfiles = catalog.characters.filter(({ baseName }) => baseName === "タッカ・シャントリエリ");
const suisenProfiles = catalog.characters.filter(({ baseName }) => baseName === "スイセン");
const ryeProfiles = catalog.characters.filter(({ baseName }) => baseName === "ライムギ");
const dendrobiumProfiles = catalog.characters.filter(({ baseName }) => baseName === "デンドロビウム");
const ivyProfiles = catalog.characters.filter(({ baseName }) => baseName === "アイビー");
const aburanaProfiles = catalog.characters.filter(({ baseName }) => baseName === "アブラナ");
const geraniumProfiles = catalog.characters.filter(({ baseName }) => baseName === "ゼラニウム");
const delphiniumProfiles = catalog.characters.filter(({ baseName }) => baseName === "デルフィニウム");
const bupleurumProfiles = catalog.characters.filter(({ baseName }) => baseName === "ブプレウルム");
const durantaProfiles = catalog.characters.filter(({ baseName }) => baseName === "デュランタ");
const achilleaProfiles = catalog.characters.filter(({ baseName }) => baseName === "アキレア");
const chicoreProfiles = catalog.characters.filter(({ baseName }) => baseName === "チコレ");
const chishaProfiles = catalog.characters.filter(({ baseName }) => baseName === "チシャ");
const aeoniumProfiles = catalog.characters.filter(({ baseName }) => baseName === "アエオニウム");
const saintpauliaProfiles = catalog.characters.filter(({ baseName }) => baseName === "セントポーリア");
const umeProfiles = catalog.characters.filter(({ baseName }) => baseName === "ウメ");
const kuroyuriProfiles = catalog.characters.filter(({ baseName }) => baseName === "クロユリ");
const nadeshikoProfiles = catalog.characters.filter(({ baseName }) => baseName === "ナデシコ");
const katabamiProfiles = catalog.characters.filter(({ baseName }) => baseName === "カタバミ");
const shakuyakuProfiles = catalog.characters.filter(({ baseName }) => baseName === "シャクヤク");
const hopProfiles = catalog.characters.filter(({ baseName }) => baseName === "ホップ");
const curcumaProfiles = catalog.characters.filter(({ baseName }) => baseName === "クルクマ");
const ojigisouProfiles = catalog.characters.filter(({ baseName }) => baseName === "オジギソウ");
const cowslipProfiles = catalog.characters.filter(({ baseName }) => baseName === "カウスリップ");
const hoshikujakuProfiles = catalog.characters.filter(({ baseName }) => baseName === "ホシクジャク");
const tarragonProfiles = catalog.characters.filter(({ baseName }) => baseName === "タラゴン");
const cardamineProfiles = catalog.characters.filter(({ baseName }) => baseName === "カルダミネ・リラタ");
const purplePansyProfiles = catalog.characters.filter(({ baseName }) => baseName === "パープルパンジー");
const bleedingHeartProfiles = catalog.characters.filter(({ baseName }) => baseName === "ヨウラクボタン");
const verbascumProfiles = catalog.characters.filter(({ baseName }) => baseName === "バーバスカム");
const tatsutasouProfiles = catalog.characters.filter(({ baseName }) => baseName === "タツタソウ");
const jasmineProfiles = catalog.characters.filter(({ baseName }) => baseName === "ジャスミン");
const cerastiumProfiles = catalog.characters.filter(({ baseName }) => baseName === "セラスチウム");
const edelweissProfiles = catalog.characters.filter(({ baseName }) => baseName === "エーデルワイス");
const blackBaccaraProfiles = catalog.characters.filter(({ baseName }) => baseName === "ブラックバッカラ");
const cymbidiumProfiles = catalog.characters.filter(({ baseName }) => baseName === "シンビジューム");
const snowflakeProfiles = catalog.characters.filter(({ baseName }) => baseName === "スノーフレーク");
const ginranProfiles = catalog.characters.filter(({ baseName }) => baseName === "ギンラン");
const daisyProfiles = catalog.characters.filter(({ baseName }) => baseName === "デージー");
const enokorogusaProfiles = catalog.characters.filter(({ baseName }) => baseName === "エノコログサ");
const germanIrisProfiles = catalog.characters.filter(({ baseName }) => baseName === "ジャーマンアイリス");
const gekkabijinProfiles = catalog.characters.filter(({ baseName }) => baseName === "ゲッカビジン");
const epidendrumProfiles = catalog.characters.filter(({ baseName }) => baseName === "エピデンドラム");
const momijiProfiles = catalog.characters.filter(({ baseName }) => baseName === "モミジ");
const lantanaProfiles = catalog.characters.filter(({ baseName }) => baseName === "ランタナ");
const violaProfiles = catalog.characters.filter(({ baseName }) => baseName === "ビオラ");
const oxalisProfiles = catalog.characters.filter(({ baseName }) => baseName === "オキザリス");
const baikamoProfiles = catalog.characters.filter(({ baseName }) => baseName === "バイカモ");
const warunasubiProfiles = catalog.characters.filter(({ baseName }) => baseName === "ワルナスビ");
const streptocarpusProfiles = catalog.characters.filter(({ baseName }) => baseName === "ストレプトカーパス");
const artemisiaProfiles = catalog.characters.filter(({ baseName }) => baseName === "アルテミシア");
const viburnumProfiles = catalog.characters.filter(({ baseName }) => baseName === "ビバーナム");
const angelicaProfiles = catalog.characters.filter(({ baseName }) => baseName === "アンゼリカ");
const verbenaProfiles = catalog.characters.filter(({ baseName }) => baseName === "クマツヅラ");
const inushoumaProfiles = catalog.characters.filter(({ baseName }) => baseName === "イヌショウマ");
for (const [profiles, versions, skins, ids, loginLines] of [
  [manryouProfiles, 4, 2, 15, 6],
  [snowdropProfiles, 5, 2, 17, 6],
  [lavenderProfiles, 5, 1, 17, 6],
  [serruriaProfiles, 5, 2, 18, 6],
  [oshiroibanaProfiles, 3, 2, 12, 4],
  [sankakusabotenProfiles, 4, 1, 15, 5],
  [sabotenProfiles, 4, 0, 13, 5],
  [isogikuProfiles, 5, 4, 20, 6],
  [alstroemeriaProfiles, 4, 2, 15, 5],
  [kitsunenobotanProfiles, 2, 3, 10, 3],
  [saffronProfiles, 6, 2, 23, 7],
  [heleniumProfiles, 4, 2, 15, 5],
  [ipheionProfiles, 4, 2, 16, 5],
  [oncidiumProfiles, 6, 4, 23, 7],
  [chocolateCosmosProfiles, 3, 1, 12, 4],
  [hototogisuProfiles, 3, 1, 12, 4],
  [koonitabirakoProfiles, 4, 3, 15, 5],
  [hinasouProfiles, 4, 1, 13, 5],
  [sigillariaProfiles, 4, 3, 15, 5],
  [mintProfiles, 2, 1, 9, 3],
  [blueLotusProfiles, 2, 1, 8, 3],
  [hatsuyukisouProfiles, 5, 4, 21, 7],
  [hanamomoProfiles, 5, 1, 17, 6],
  [meconopsisProfiles, 5, 2, 18, 6],
  [yukiyanagiProfiles, 2, 1, 8, 3],
  [sangobanaProfiles, 2, 1, 9, 3],
  [kurumiProfiles, 3, 0, 10, 4],
  [onamomiProfiles, 1, 0, 4, 2],
  [hagiProfiles, 2, 0, 6, 3],
  [kukoProfiles, 4, 1, 13, 6],
  [hennaProfiles, 3, 0, 10, 4],
  [inushoumaProfiles, 2, 1, 8, 2],
  [sakuraProfiles, 4, 1, 14, 5],
  [suirenProfiles, 4, 6, 21, 5],
  [waremokouProfiles, 4, 1, 15, 5],
  [apricotProfiles, 4, 1, 14, 5],
  [tsutsujiProfiles, 4, 2, 16, 5],
  [shuumeigikuProfiles, 4, 1, 13, 5],
  [plumeriaProfiles, 4, 1, 15, 6],
  [enishidaProfiles, 3, 0, 9, 4],
  [ganraikouProfiles, 3, 1, 10, 4],
  [stargrassProfiles, 3, 3, 12, 3],
  [taccaProfiles, 3, 2, 11, 4],
  [suisenProfiles, 2, 0, 6, 3],
  [ryeProfiles, 1, 0, 3, 2],
  [dendrobiumProfiles, 5, 1, 18, 6],
  [ivyProfiles, 4, 0, 14, 5],
  [aburanaProfiles, 3, 1, 12, 4],
  [geraniumProfiles, 3, 1, 11, 4],
  [delphiniumProfiles, 3, 0, 11, 4],
  [bupleurumProfiles, 3, 1, 11, 4],
  [durantaProfiles, 3, 0, 10, 4],
  [achilleaProfiles, 2, 0, 7, 3],
  [chicoreProfiles, 2, 1, 8, 3],
  [chishaProfiles, 2, 1, 7, 2],
  [aeoniumProfiles, 1, 0, 4, 2],
  [saintpauliaProfiles, 3, 1, 12, 4],
  [umeProfiles, 3, 0, 10, 4],
  [kuroyuriProfiles, 3, 1, 11, 4],
  [nadeshikoProfiles, 3, 0, 10, 4],
  [katabamiProfiles, 3, 0, 11, 4],
  [shakuyakuProfiles, 3, 0, 9, 4],
  [hopProfiles, 3, 0, 11, 4],
  [curcumaProfiles, 3, 1, 10, 4],
  [ojigisouProfiles, 3, 1, 11, 4],
  [cowslipProfiles, 3, 0, 10, 4],
  [hoshikujakuProfiles, 3, 1, 11, 4],
  [tarragonProfiles, 3, 0, 9, 4],
  [cardamineProfiles, 3, 0, 9, 4],
  [purplePansyProfiles, 2, 2, 9, 3],
  [bleedingHeartProfiles, 2, 0, 7, 3],
  [verbascumProfiles, 2, 0, 6, 2],
  [tatsutasouProfiles, 2, 0, 6, 3],
  [jasmineProfiles, 2, 1, 8, 3],
  [cerastiumProfiles, 2, 0, 6, 3],
  [edelweissProfiles, 3, 1, 11, 4],
  [blackBaccaraProfiles, 3, 1, 11, 4],
  [cymbidiumProfiles, 3, 1, 12, 4],
  [snowflakeProfiles, 2, 1, 9, 3],
  [ginranProfiles, 3, 1, 11, 4],
  [daisyProfiles, 3, 0, 9, 4],
  [enokorogusaProfiles, 3, 1, 12, 4],
  [germanIrisProfiles, 3, 1, 12, 4],
  [gekkabijinProfiles, 3, 1, 11, 4],
  [epidendrumProfiles, 3, 0, 10, 4],
  [momijiProfiles, 3, 0, 10, 4],
  [lantanaProfiles, 3, 0, 11, 4],
  [violaProfiles, 3, 0, 9, 4],
  [oxalisProfiles, 3, 0, 11, 3],
  [baikamoProfiles, 3, 0, 11, 3],
  [warunasubiProfiles, 3, 4, 14, 4],
  [streptocarpusProfiles, 3, 0, 9, 4],
  [artemisiaProfiles, 3, 0, 11, 4],
  [viburnumProfiles, 3, 1, 12, 3],
  [angelicaProfiles, 3, 0, 10, 3],
  [verbenaProfiles, 3, 2, 11, 4],
]) {
  assert.equal(profiles.filter(p => !p.skinNames).length, versions);
  assert.equal(profiles.filter(p => p.skinNames).length, skins);
  assert.equal(new Set(profiles.flatMap(p => p.masterCharacterIds)).size, ids);
  assert.equal(profiles.flatMap(p => Object.keys(p.loginBonusEntries ?? {})).length, loginLines);
}
const firstTierProfiles = [anemoneProfiles, nemunokiProfiles, ancientKnightProfiles, cattleyaProfiles,
  shirotaegikuProfiles, cyclamenProfiles, higanbanaProfiles, enoteraProfiles, manryouProfiles, snowdropProfiles,
  lavenderProfiles, serruriaProfiles, oshiroibanaProfiles, sankakusabotenProfiles, sabotenProfiles,
  isogikuProfiles, alstroemeriaProfiles, kitsunenobotanProfiles, saffronProfiles,
  heleniumProfiles, ipheionProfiles, oncidiumProfiles, chocolateCosmosProfiles,
  hototogisuProfiles, koonitabirakoProfiles, hinasouProfiles, sigillariaProfiles, mintProfiles, blueLotusProfiles, hatsuyukisouProfiles,
  hanamomoProfiles, meconopsisProfiles, yukiyanagiProfiles, sangobanaProfiles, kurumiProfiles, onamomiProfiles, hagiProfiles].flat();
const secondTierProfiles = [...kukoProfiles, ...hennaProfiles, ...inushoumaProfiles, ...sakuraProfiles, ...suirenProfiles, ...waremokouProfiles, ...apricotProfiles, ...tsutsujiProfiles, ...shuumeigikuProfiles,
  ...plumeriaProfiles, ...enishidaProfiles, ...ganraikouProfiles, ...stargrassProfiles, ...taccaProfiles, ...suisenProfiles,
  ...ryeProfiles, ...dendrobiumProfiles, ...ivyProfiles, ...aburanaProfiles,
  ...geraniumProfiles, ...delphiniumProfiles, ...bupleurumProfiles, ...durantaProfiles,
  ...achilleaProfiles, ...chicoreProfiles, ...chishaProfiles, ...aeoniumProfiles, ...saintpauliaProfiles,
  ...umeProfiles, ...kuroyuriProfiles, ...nadeshikoProfiles, ...katabamiProfiles,
  ...shakuyakuProfiles, ...hopProfiles, ...curcumaProfiles, ...ojigisouProfiles,
  ...cowslipProfiles, ...hoshikujakuProfiles, ...tarragonProfiles, ...cardamineProfiles,
  ...purplePansyProfiles, ...bleedingHeartProfiles, ...verbascumProfiles, ...tatsutasouProfiles, ...jasmineProfiles, ...cerastiumProfiles,
  ...edelweissProfiles, ...blackBaccaraProfiles, ...cymbidiumProfiles, ...snowflakeProfiles,
  ...ginranProfiles, ...daisyProfiles, ...enokorogusaProfiles, ...germanIrisProfiles,
  ...gekkabijinProfiles, ...epidendrumProfiles, ...momijiProfiles, ...lantanaProfiles,
  ...violaProfiles, ...oxalisProfiles, ...baikamoProfiles,
  ...warunasubiProfiles, ...streptocarpusProfiles, ...artemisiaProfiles,
  ...viburnumProfiles, ...angelicaProfiles, ...verbenaProfiles];
const thirdTierProfiles = [];
for (const [name, personId, versions] of [
  ["ロイヤルプリンセス",14,[[111903,111904,411903,411904],[111923,111924,411923]]],
  ["ノヴァーリス",15,[[111905,111906,411905,411906],[111911,111912,411911]]],
  ["アジサイ",19,[[120203,120204,420203,420204],[120205,120206,420205,420206]]],
  ["ヒマワリ",4,[[120801,120802,420801,420802],[120853,120854,420853,420854]]],
  ["アカバナスイレン",22,[[121303,121304,421303,421304],[121311,121312,421311,421312]]],
  ["カサブランカ",34,[[122701,122702,422701,422702],[122733,122734,422733]]],
  ["ヤマユリ",54,[[122703,122704,422703,422704],[122739,122740,422739]]],
  ["スズラン",56,[[131401,131402,431401,431402],[131403,131404,431403]]],
  ["スミレ",57,[[131501,131502,431501,431502],[131509,131510,431509,431510]]],
  ["バラ",63,[[131905,131906,431905,431906],[131945,131946,431945]]],
  ["アマリリス",2,[[132001,132002,432001,432002],[132013,132014,432013,432014]]],
  ["ヒノキ",38,[[132101,132102,432101,432102],[132103,132104,432103]]],
  ["シロツメクサ",11,[[142201,142202,442201,442202],[142411,142412,442411]]],
  ["キンモクセイ",31,[[142401,142402,442401,442402],[143305,143306,443305]]],
  ["ヘリコニア",12,[[150605,150606,450605,450606],[152701,152702,452701,452702]]],
  ["レッドチューリップ",62,[[152705,152706,452705,452706],[152727,152728,452727]]],
  ["イエローチューリップ",45,[[152707,152708,452707,452708],[152729,152730,452729]]],
  ["パープルチューリップ",46,[[152709,152710,452709,452710],[152733,152734,452733]]],
  ["ホワイトチューリップ",47,[[152711,152712,452711,452712],[152731,152732,452731]]],
  ["レシュノルティア",73,[[113001,113002,413001,413002],[113101,113102,413101]]],
  ["ヒメユリ",74,[[122707,122708,422707,422708],[122737,122738,422737,422738]]],
  ["モモ",76,[[131911,131912,431911,431912],[131947,131948,431947]]],
  ["キルタンサス",78,[[132003,132004,432003,432004],[132009,132010,432009]]],
  ["ハナミズキ",84,[[153201,153202,453201],[153203,153204,453203,453204]]],
  ["オトギリソウ",93,[[143801,143802,443801,443802],[143803,143804,443803,443804]]],
  ["サザンクロス",95,[[133001,133002,433001,433002],[133003,133004,433003,433004]]],
  ["チェリーセージ",96,[[111103,111104,411103,411104],[111109,111110,411109,411110]]],
  ["ハナショウブ",98,[[140401,140402,440401,440402],[140403,140404,440403,440404]]],
  ["イオノシジウム",101,[[112809,112810,412809],[112815,112816,412815,412816]]],
  ["オオオニバス",109,[[121305,121306,421305],[121307,121308,421307]]],
  ["ナイトフロックス",307,[[154401,154402,454401,454402],[154407,154408,454407,454408]]],
  ["キンギョソウ",114,[[134101,134102,434101,434102],[134103,134104,434103,434104]]],
  ["ハリエンジュ",116,[[132405,132406,432405,432406],[132417,132418,432417]]],
  ["ススキ",118,[[143501,143502,443501,443502],[143503,143504,443503]]],
  ["ウサギノオ",119,[[133501,133502,433501],[133503,133504,433503,433504]]],
  ["ルナリア",120,[[150201,150202,450201,450202],[150205,150206,450205,450206]]],
  ["ローレンティア",122,[[140701,140702,440701,440702],[140703,140704,440703,440704]]],
  ["ペポ",132,[[124003,124004,424003],[124005,124006,424005]]],
  ["エキナセア",135,[[140809,140810,440809,440810],[140825,140826,440825,440826]]],
  ["サンダーソニア",141,[[122709,122710,422709,422710],[122723,122724,422723]]],
  ["ポインセチア",143,[[116001,116002,416001,416002],[116007,116008,416007,416008]]],
  ["ホーリー",145,[[116201,116202,416201,416202],[116203,116204,416203,416204]]],
  ["センリョウ",146,[[126501,126502,426501,426502],[126503,126504,426503]]],
  ["ユリ",152,[[122711,122712,422711,422712],[122729,122730,422729]]],
  ["アカシア",155,[[132403,132404,432403],[132415,132416,432415]]],
  ["ベロニカ",159,[[144401,144402,444401,444402],[144425,144426,444425]]],
  ["シャムサクララン",279,[[157301,157302,457301],[157303,157304,457303,457304]]],
  ["ラナンキュラス",161,[[132907,132908,432907,432908],[132933,132934,432933]]],
  ["ヒメシャラ",162,[[121701,121702,421701,421702],[121703,121704,421703]]],
  ["ベルゲニア",163,[[117601,117602,417601,417602],[117603,117604,417603,417604]]],
  ["ローズマリー",170,[[111105,111106,411105,411106],[111113,111114,411113,411114]]],
  ["ゲウム",524,[[151915,151916,451915,451916]]],
  ["コットン",703,[[110101,110102,410101]]],
  ["ツバキ",50,[[111701,111702,411701,411702],[111703,111704,411703,411704]]],
  ["ホワイトパンジー",13,[[111501,111502,411501,411502],[111507,111508,411507]]],
  ["イエローパンジー",17,[[111503,111504,411503,411504],[111509,111510,411509]]],
  ["リコ", 772, [[170005,170006,470005], [170009,170010,470009], [170015,170016,470015]]],
  ["シルキト", 783, [[170003,170004,470003], [170013,170014,470013]]],
  ["サクラソウ", 805, [[150901,150902,450901,450902], [150903,150904,450903]]],
  ["ハシリドコロ", 810, [[165615,165616,465615,465616], [165619,165620,465619], [165621,165622,465621]]],
  ["ブルーベリー", 674, [[154211,154212,454211,454212], [154213,154214,454213]]],
  ["マンチニール", 683, [[166001,166002,466001,466002], [166003,166004,466003]]],
  ["オーニソガラム", 688, [[166709,166710,466709], [166711,166712,466711]]],
  ["イオノプシジウム", 725, [[110307,110308,410307,410308], [110309,110310,410309]]],
  ["リーガルリリー", 615, [[152723,152724,452723], [152737,152738,452737]]],
  ["ヒマ", 629, [[146001,146002,446001], [146003,146004,446003]]],
  ["アーティチョーク", 653, [[110825,110826,410825,410826], [110839,110840,410839]]],
  ["ムスカリ", 669, [[136705,136706,436705], [136707,136708,436707]]],
  ["カヤナ", 494, [[144901,144902,444901], [144903,144904,444903]]],
  ["オレンジ", 532, [[133005,133006,433005], [133007,133008,433007]]],
  ["アザミ", 546, [[130811,130812,430811], [130819,130820,430819]]],
  ["バジル", 573, [[161103,161104,461103], [161117,161118,461117,461118]]],
  ["サワギキョウ", 375, [[160703,160704,460703,460704], [160705,160706,460705]]],
  ["ウェルウィッチア", 378, [[120003,120004,420003,420004], [190003,190004,490003]]],
  ["スターチス", 386, [[160019,160020,460019,460020], [160041,160042,460041]]],
  ["ディアスキア", 421, [[144407,144408,444407,444408], [144413,144414,444413]]],
  ["イベリス", 190, [[130303,130304,430303], [130305,130306,430305,430306]]],
  ["ラークスパー", 322, [[152905,152906,452905,452906], [152911,152912,452911,452912]]],
  ["アズキ", 362, [[142409,142410,442409,442410], [142413,142414,442413]]],
  ["ヒツジグサ", 370, [[161301,161302,461301], [161303,161304,461303]]],
  ["センニチコウ", 30, [[141901,141902,441901,441902], [142209,142210,442209,442210]]],
  ["ヤマブキ", 91, [[161901,161902,461901], [141911,141912,441911]]],
  ["サクランボ", 92, [[131915,131916,431915], [131931,131932,431931,431932]]],
  ["ディプラデニア", 108, [[125001,125002,425001,425002], [125009,125010,425009,425010]]],
  ["レッドジンジャー", 67, [[121201,121202,421201], [121211,121212,421211]]],
  ["オトメユリ", 55, [[122705,122706,422705,422706], [122735,122736,422735]]],
  ["イチゴ", 7, [[131901,131902,431901,431902], [131955,131956,431955]]],
  ["コスモス", 58, [[140801,140802,440801,440802], [140847,140848,440847,440848]]],
  ["アグロステンマ", 364, [[151805,151806,451805]]],
  ["サカキ", 417, [[121705,121706,421705,421706], [121707,121708,421707]]],
  ["プルーン", 565, [[131937,131938,431937,431938]]],
  ["プルモナリア", 570, [[112701,112702,412701,412702]]],
  ["ホルムショルディア", 679, [[141119,141120,441119]]],
  ["トウガラシ", 663, [[145601,145602,445601], [145603,145604,445603]]],
  ["オイランソウ", 699, [[140027,140028,440027], [140045,140046,440045]]],
  ["バニーカクタス", 774, [[121001,121002,421001], [121003,121004,421003]]],
  ["ヒスイカズラ", 813, [[122405,122406,422405], [122409,122410,422409]]],
  ["ポトス", 582, [[153405,153406,453405], [153409,153410,453409], [153411,153412,453411]]],
  ["ネコヤナギ", 587, [[130015,130016,430015], [130069,130070,430069]]],
  ["ブリオニア", 590, [[144005,144006,444005], [144007,144008,444007,444008]]],
  ["ゴデチア", 460, [[124307,124308,424307], [124309,124310,424309]]],
  ["グロリオサ", 525, [[122717,122718,422717], [122731,122732,422731]]],
  ["コンボルブルス", 557, [[162301,162302,462301], [162303,162304,462303]]],
  ["ブラックベリー", 563, [[121903,121904,421903], [121911,121912,421911]]],
  ["コムギ", 358, [[153501,153502,453501], [153503,153504,453503]]],
  ["レインボーローズ", 377, [[121901,121902,421901,421902], [121907,121908,421907]]],
  ["セダム", 387, [[168101,168102,468101,468102], [168105,168106,468105]]],
  ["バイカソウ", 440, [[160017,160018,460017,460018], [160055,160056,460055]]],
  ["スキラ", 444, [[130013,130014,430013,430014], [130051,130052,430051]]],
  ["ツキミソウ", 110, [[124301,124302,424301,424302], [124305,124306,424305,424306]]],
  ["キンレンカ", 121, [[145701,145702,445701,445702], [145703,145704,445703]]],
  ["バルーンバイン", 160, [[147501,147502,447501,447502], [147503,147504,447503,447504]]],
  ["ハス", 261, [[169701,169702,469701], [169703,169704,469703]]],
  ["コデマリ", 274, [[151907,151908,451907,451908], [151913,151914,451913], [151919,151920,451919,451920]]],
]) {
  const profiles = catalog.characters.filter(p => p.baseName === name);
  thirdTierProfiles.push(...profiles);
  assert.equal(profiles.length, versions.length + (["ヒノキ", "ホワイトパンジー", "イエローパンジー", "サカキ", "サクランボ", "カヤナ"].includes(name) ? 2 : name === "ポトス" ? 4 : Number(["ベロニカ", "ユリ", "サザンクロス", "チェリーセージ", "レシュノルティア", "モモ", "キルタンサス", "ハナミズキ", "ヘリコニア", "レッドチューリップ", "イエローチューリップ", "パープルチューリップ", "ホワイトチューリップ", "アマリリス", "シロツメクサ", "キンモクセイ", "カサブランカ", "ヤマユリ", "スズラン", "スミレ", "バラ", "ロイヤルプリンセス", "ノヴァーリス", "アジサイ", "ヒマワリ", "アカバナスイレン", "コットン", "ツバキ", "リコ", "オーニソガラム", "イオノプシジウム", "バジル", "ハス", "ゴデチア", "グロリオサ", "ネコヤナギ", "トウガラシ", "バニーカクタス", "ヒスイカズラ", "レッドジンジャー", "オトメユリ", "イチゴ", "コスモス", "センニチコウ", "ヤマブキ", "ディプラデニア"].includes(name))));
  for (const ids of versions) {
    const profile = profiles.find(p => p.masterCharacterIds.includes(ids[0]));
    assert.deepEqual([...profile.masterCharacterIds], ids);
    assert.ok(Object.keys(profile.bonusStageEntries).length);
    const keys = ["c/" + ids[0] + "/fkg_loginbonus"];
    if (ids === versions[0] && ![4, 12, 13, 15, 17, 19, 31, 34, 120, 122, 141, 161, 170, 95, 98, 45, 46, 47, 62, 54, 703, 322, 362, 378, 421, 440, 565, 573, 615, 653, 669, 674, 683, 688, 725, 783, 805, 810, 813].includes(personId)) keys.push("f/" + personId + "/fkg_" + String(personId).padStart(6, "0") + "_loginbonus_forever");
    assert.deepEqual(Object.keys(profile.loginBonusVoiceEntries).sort(), keys);
    assert.deepEqual(Object.values(profile.loginBonusEntries).sort(), Object.values(profile.loginBonusVoiceEntries).sort());
  }
}
for (const [ids, base, dress, label] of [
  [[111903001],111903,"4コマ劇場","4格剧场"],
  [[111905001],111905,"4コマ劇場","4格剧场"],
  [[120203001],120203,"4コマ劇場","4格剧场"],
  [[120801001],120801,"4コマ劇場","4格剧场"],
  [[121303001],121303,"4コマ劇場","4格剧场"],
  [[122701001],122701,"4コマ劇場","4格剧场"],
  [[122703001],122703,"4コマ劇場","4格剧场"],
  [[131401001],131401,"4コマ劇場","4格剧场"],
  [[131501001],131501,"4コマ劇場","4格剧场"],
  [[131905001],131905,"4コマ劇場","4格剧场"],
  [[132001001],132001,"4コマ劇場","4格剧场"],
  [[132101001],132101,"ウェディングドレス","婚纱"],
  [[132101002],132101,"4コマ劇場","4格剧场"],
  [[142201001],142201,"4コマ劇場","4格剧场"],
  [[142401001],142401,"4コマ劇場","4格剧场"],
  [[152701001],152701,"4コマ劇場","4格剧场"],
  [[152705001],152705,"4コマ劇場","4格剧场"],
  [[152707001],152707,"4コマ劇場","4格剧场"],
  [[152709001],152709,"4コマ劇場","4格剧场"],
  [[152711001],152711,"4コマ劇場","4格剧场"],
  [[113001001],113001,"4コマ劇場","4格剧场"],
  [[131911001],131911,"4コマ劇場","4格剧场"],
  [[132003001],132003,"4コマ劇場","4格剧场"],
  [[153201001],153201,"4コマ劇場","4格剧场"],
  [[133001001],133001,"4コマ劇場","4格剧场"],
  [[111103001],111103,"4コマ劇場","4格剧场"],
  [[122711001],122711,"4コマ劇場","4格剧场"],
  [[144425001],144425,"クリスマス　セクシー","圣诞　性感"],
  [[110101000],110101,"別バージョン","其他版本"],
  [[111701001],111701,"4コマ劇場","4格剧场"],
  [[111501000],111501,"バナナ","香蕉"],
  [[111501001],111501,"4コマ劇場","4格剧场"],
  [[111503000],111503,"バナナ","香蕉"],
  [[111503001],111503,"4コマ劇場","4格剧场"],
  [[170005000], 170005, "別バージョン", "其他版本"],
  [[166709001], 166709, "4コマ劇場", "4格剧场"],
  [[110307001], 110307, "4コマ劇場", "4格剧场"],
  [[144901000], 144901, "別バージョン", "其他版本"],
  [[144902000], 144901, "別バージョン", "其他版本"],
  [[161117001], 161117, "クリスマス　セクシー", "圣诞　性感"],
  [[141901001], 141901, "4コマ劇場", "4格剧场"],
  [[161901001], 161901, "4コマ劇場", "4格剧场"],
  [[131915001], 131915, "4コマ劇場", "4格剧场"],
  [[131931000], 131931, "別バージョン", "其他版本"],
  [[125001001], 125001, "ウェディングドレス", "婚纱"],
  [[121201001], 121201, "4コマ劇場", "4格剧场"],
  [[122705001], 122705, "4コマ劇場", "4格剧场"],
  [[131901001], 131901, "4コマ劇場", "4格剧场"],
  [[140801001], 140801, "4コマ劇場", "4格剧场"],
  [[121706000], 121705, "別バージョン", "其他版本"],
  [[421705000], 121705, "別バージョン", "其他版本"],
  [[145601001], 145601, "4コマ劇場", "4格剧场"],
  [[121001001], 121001, "4コマ劇場", "4格剧场"],
  [[122405001], 122405, "4コマ劇場", "4格剧场"],
  [[124307001], 124307, "4コマ劇場", "4格剧场"],
  [[122717001], 122717, "4コマ劇場", "4格剧场"],
  [[130015001], 130015, "4コマ劇場", "4格剧场"],
  [[153405001, 153405002], 153405, "スコップちゃん", "小铲子"],
  [[153405003], 153405, "バニー", "兔女郎"],
  [[153405004], 153405, "スコップ THE ゴールデン", "黄金小铲子"],
  [[153411000], 153411, "別バージョン", "其他版本"],
]) {
  const id = ids[0];
  const skin = thirdTierProfiles.find(p => p.masterCharacterIds.includes(id));
  const original = thirdTierProfiles.find(p => p.masterCharacterIds.includes(base));
  assert.deepEqual([...skin.masterCharacterIds], ids);
  assert.equal(skin.skinNames[dress], label);
  assert.deepEqual(skin.bonusStageEntries, original.bonusStageEntries);
  assert.equal(skin.loginBonusReview[0].association, [110101000, 170005000, 144901000, 144902000, 153411000, 121706000, 421705000, 131931000].includes(id) ? "client-resolved-audio" : "assumed-base-fallback");
  assert.equal(skin.loginBonusVoiceEntries["c/" + base + "/fkg_loginbonus"], original.loginBonusVoiceEntries["c/" + base + "/fkg_loginbonus"]);
  assert.equal(Object.keys(skin.loginBonusVoiceEntries).length, 1);
  assert.equal(skin.loginBonusEntries, undefined);
}
const ricoStar = thirdTierProfiles.find(p => p.masterCharacterIds.includes(170009));
for (const name of ["反転せしラディエル", "終焉を謡うカセクション", "星骸のアナセリス"]) assert.ok(ricoStar.entries[name]);
const lotusSkin = thirdTierProfiles.find(p => p.masterCharacterIds.includes(169703000));
assert.equal(lotusSkin.loginBonusReview[0].association, "client-resolved-audio");
assert.deepEqual(lotusSkin.loginBonusVoiceEntries, thirdTierProfiles.find(p => p.masterCharacterIds.includes(169703)).loginBonusVoiceEntries);
const newYearProfiles = [
  ["蒲苇",[143507,143508,443507,443508],"フレイムランペイジ","烈焰狂袭"],
  ["蒲苇(新春)",[143509,143510,443509],"メェルシュトローム","咩咩大漩涡"],
  ["鸡蛋花(新春)",[125013,125014,425013],"ジャッジメント・フォール","裁决之陨"],
  ["阿尔卡(初梦)",[170017,170018,470017],"初夢のオリジオン","初梦的起源"],
  ["娜丽花(新春)",[142019,142020,442019],"氷術・ハッピーフィンイヤー","冰术·新年鱼快"],
  ["朱砂根(祝颂花神衣)",[126407,126408,426407],"瑞祥・万代の寿ぎ","瑞祥·万世祝颂"],
].map(([displayName, ids, skill, translated]) => {
  const profiles = catalog.characters.filter(p => p.masterCharacterIds?.some(id => ids.includes(id)));
  assert.equal(profiles.length, 1, displayName);
  const [profile] = profiles;
  assert.deepEqual(Array.from(profile.masterCharacterIds), ids);
  assert.equal(profile.displayName, displayName);
  assert.equal(profile.entries[skill], translated);
  assert.ok(Object.keys(profile.bonusStageEntries).length);
  return profile;
});
// Manryou and Plumeria are already included in the first two tiers.
const additionalNewYearProfiles = newYearProfiles.filter(p => !firstTierProfiles.includes(p) && !secondTierProfiles.includes(p));
assert.equal(additionalNewYearProfiles.length, 4);
assert.equal(catalog.characters.length,105 + additionalNewYearProfiles.length + additionalFourPanelCount + firstTierProfiles.length + secondTierProfiles.length + thirdTierProfiles.length);
const outerKnightNames = new Set(["ナイドホグル", "ミズウォルム", "フラスベルグ"]);
const outerKnightProfiles = catalog.characters.filter(({ baseName }) => outerKnightNames.has(baseName));
assert.equal(outerKnightProfiles.length, 9);
assert.equal(new Set(outerKnightProfiles.flatMap(({ masterCharacterIds }) => masterCharacterIds)).size, 25);
assert.equal(outerKnightProfiles.filter(({ loginBonusEntries }) => Object.keys(loginBonusEntries ?? {}).length === 1).length, 8);
const nidhoggFourPanel = outerKnightProfiles.find(({ masterCharacterIds }) => masterCharacterIds.includes(180001001));
assert.equal(nidhoggFourPanel.loginBonusEntries, undefined);
assert.equal(nidhoggFourPanel.loginBonusReview[0].association, "candidate-base-fallback");
assert.equal(catalog.ui.scopedEntries.navigationCharacterSelect["天雷の使徒"], "天雷使徒");
assert.equal(catalog.ui.scopedEntries.navigationCharacterSelect["ほっぺちゃん"], "脸颊酱");
const worldFlowerNames = new Set(["ブロス", "ウィン", "ベル", "サン", "リリ", "レン", "アマル", "アルカ"]);
const worldFlowerProfiles = catalog.characters.filter(({ baseName }) => worldFlowerNames.has(baseName));
const worldFlowerSkins = worldFlowerProfiles.filter(({ skinNames }) => skinNames);
assert.equal(worldFlowerProfiles.length - worldFlowerSkins.length,17);
assert.equal(worldFlowerSkins.length,25);
assert.equal(new Set(worldFlowerProfiles.flatMap(({ masterCharacterIds }) => masterCharacterIds)).size,77);
assert.deepEqual(Array.from(worldFlowerSkins.find(({ variant }) => variant === "彼シャツ").masterCharacterIds),[130049002,130049003]);
assert.deepEqual(Array.from(worldFlowerSkins.filter(({ variant }) => variant === "別バージョン")
  .flatMap(({ masterCharacterIds }) => Array.from(masterCharacterIds))).sort(),[190001000,190002000]);
assert.equal(catalog.ui.entries["無効化"],"禁用");
assert.equal(catalog.ui.scopedEntries.battleSkill["無効化"],"无效化");
assert.equal(catalog.ui.entries["余剰回復率"], "溢出回复率");
assert.equal(catalog.ui.scopedEntries.battleStat["余剰回復率"], "溢出回复率");
assert.equal(catalog.ui.scopedEntries.battleSkill["迎撃"], "迎击");
assert.equal(catalog.ui.entries["ガッツ"], "毅力");
assert.equal(catalog.ui.scopedEntries.battleStat["特殊回避"], "特殊回避");
assert.equal(catalog.generalMenus.filterLabels["交換所"], "交换所");
assert.equal(catalog.ui.entries["好感度・咲実装"], "好感度·咲上线");
assert.equal(catalog.generalMenus.filterLabels["4コマ劇場"], "4格剧场");
for (const kind of ["命", "攻", "守"]) {
  const source = `霊獣 ${kind}のアンプルゥ`;
  const target = `灵兽 ${kind}之安瓿`;
  assert.equal(catalog.ui.entries[source], target);
  assert.equal(catalog.ui.materialEntries[source], target);
  assert.equal(catalog.ui.materialEntries[source+"・上"], target+"·上");
}
for (const chapter of ["序章", ...Array.from({length: 10}, (_, index) => `第${index+1}章`)]) {
  const source = `アクアシャドウ像 ${chapter}`;
  const target = `水影雕像·${chapter}`;
  assert.equal(catalog.ui.missions.rewards[source], target);
  assert.equal(catalog.ui.materialEntries[source], target);
}
assert.equal(catalog.ui.normalizedBlocklist.length,24);
const legacy = background.buildStoryRules(folders).find(rule=>rule.action.type==="redirect");
const baseUrlFilter = legacy.condition.urlFilter.slice(0,-1);
rules = [
  {...legacy,condition:{...legacy.condition,urlFilter:baseUrlFilter+"|"}},
  {...legacy,id:legacy.id+1,condition:{...legacy.condition,urlFilter:baseUrlFilter+"?"}},
];
const redirectRules = () => rules.filter(rule=>rule.action.type==="redirect");
const storyFileCount = folders["character story"].length + folders["main and event story"].length;
assert.deepEqual({...await background.updateStoryRedirects(folders)},{count:storyFileCount,regex:0});
assert.equal(redirectRules().length,storyFileCount);
assert.equal(rules.length,storyFileCount+1);
assert.equal(rules.filter(rule=>rule.action.type==="allow"&&rule.condition.regexFilter).length,1);
assert(!redirectRules().some(rule=>rule.condition.regexFilter || !rule.condition.urlFilter.endsWith("^")));
await background.updateStoryRedirects(folders);
assert.equal(writes,1);
const host = "https://dugrqaqinbtcq.cloudfront.net/product/ynnFQcGDLfaUcGhp/";
const applies = (rule,url) => {
  const {regexFilter,urlFilter} = rule.condition;
  if (regexFilter) return new RegExp(regexFilter).test(url);
  const text = urlFilter.slice(1,-1);
  if (!url.startsWith(text)) return false;
  const next = url.charAt(text.length);
  return next === "" || !/[a-zA-Z0-9_.%\-]/u.test(next);
};
const redirected = url => {
  const matched = rules.filter(rule=>applies(rule,url)).sort((a,b)=>b.priority-a.priority);
  return matched[0]?.action.type==="redirect" ? matched[0] : undefined;
};
const named = "58f78ad40a234c0bfa88d955219f995e.bin";
const storyPath = "assets/event/story/"+named;
for (const suffix of ["","?v=sample"]) assert(redirected(host+storyPath+suffix));
for (const url of [host+storyPath+".bak",host+storyPath+"1",host+storyPath+"/extra",host+storyPath+";v=sample",
  host+storyPath+"%2Fextra",host+"assets/event/story/other.bin?name="+named,host+"assets/event/story/prefix"+named,
  host.replace(".net/",".org/")+storyPath,host.replace("ynnFQcGDLfaUcGhp","other")+storyPath]) {
  assert(!redirected(url),url);
}
assert.equal(folders["main and event story"].length,33);
const nerineNewYearQuest = "618f82c6d7947a47e282de77852c8661.bin";
assert(folders["character story"].includes(nerineNewYearQuest));
assert.deepEqual(folders["story-meta"].json["story-paths.json"].storyPaths[nerineNewYearQuest], ["assets/event/story/" + nerineNewYearQuest]);
const newYearStories = folders["story-meta"].json["story-new-year-2027.json"].storySpeakers.files;
assert.equal(new Set(newYearStories).size, 9);
for (const file of newYearStories) {
  assert(folders["main and event story"].includes(file), file);
  assert.equal(catalog.storySpeakers[file]["パンパスグラス"], "蒲苇");
  assert.deepEqual(folders["story-meta"].json["story-paths.json"].storyPaths[file], ["assets/event/story/" + file]);
  assert(!redirected(host + "assets/event/story/" + file + ".bak"));
}
for (const file of [
  "0b3fe5e66626ffb29068d97e9d3a2fa5.bin",
  "5e8758a1d8a7f9ffc2e06d905b5b2636.bin",
  "c9b27fa891abcced88478b0fd48bb66d.bin",
  "816b820e159518b033b8982cf7fd58a1.bin",
  "0996451a0806df8f11924e28fdd1d4c0.bin",
  "ab2d7a7f190141156be72b8307307b78.bin",
  "bafdc3f72d6b1584e78137cee9668b06.bin",
  "becfc7b876a3b23f4a2724daaa1a6c1d.bin",
]) {
  assert(folders["main and event story"].includes(file),file);
}
assert.equal(catalog.storySpeakers["5e8758a1d8a7f9ffc2e06d905b5b2636.bin"]["コルベット"],"加拿大耧斗菜");
assert.equal(catalog.storySpeakers["816b820e159518b033b8982cf7fd58a1.bin"]["ヒルガオ"],"柔毛打碗花");
for (const file of folders["main and event story"]) {
  const path = "assets/event/story/"+file;
  const localRules = redirectRules().filter(rule=>rule.action.redirect.extensionPath.endsWith("/"+file));
  assert.equal(localRules.length,1,file);
  assert.equal(localRules[0].condition.urlFilter,"|"+host+path+"^");
  for (const suffix of ["","?v=sample"]) {
    assert.equal(redirected(host+path+suffix)?.action.redirect.extensionPath,
      "/locales/zh-CN/main%20and%20event%20story/"+file);
  }
}
const frostStory = folders["story-meta"].json["story-frost-little-thorn.json"];
assert.equal(frostStory.storySpeakers.files.length,6);
for (const file of frostStory.storySpeakers.files) {
  assert(folders["main and event story"].includes(file),file);
  assert.deepEqual(folders["story-meta"].json["story-paths.json"].storyPaths[file],["assets/event/story/"+file]);
  assert.equal(catalog.storySpeakers[file]["ウィン"],"Win");
  assert.equal(catalog.storySpeakers[file]["ヒーちゃん"],"小希");
}
const firstGetPaths = Object.entries(folders["story-meta"].json["story-paths.json"].storyPaths)
  .flatMap(([file, paths]) => paths.filter(path => path.startsWith("assets/event/new/")).map(path => [file, path]));
assert(firstGetPaths.length > 0);
for (const [file, path] of firstGetPaths) {
  assert(folders["character story"].includes(file),file);
  for (const suffix of ["","?v=sample"]) {
    assert.equal(redirected(host+path+suffix)?.action.redirect.extensionPath,
      "/locales/zh-CN/character%20story/"+file);
  }
  assert(!redirected(host+path+"/extra"),path);
}
const hanamomoByDir = {
  dscene: ["a479b2eb76fd2b19b24d2dbe1834e20d.bin", "2cd40175745b9b0626133b8040419142.bin", "7791db7031f59233f7aba8227f8248cc.bin", "1f737805b92a193d927bedc655d7c244.bin", "da9d2cdd0811d94be5732da6042b2b6d.bin"],
  hscene_r18: ["031efdff8be39070d5e559a02547bfe1.bin", "44a2302e60a010f75ee1b73047a16734.bin", "e4149e285ee989ab8d75009066af8565.bin", "c64f6153030255752b5aac9d848e4c05.bin", "d5bd8460bcbb70eda074cd94490ab201.bin", "e65850e9bd7baab4daf041027ebcd776.bin", "7d05e89a68f13351063de92311f6cd43.bin", "bf01a7a3cf1bbdfa73972222d5ff58d3.bin", "cdd593690fd1357ed7abbd10b4cf66a4.bin"],
  ks: ["2e5555dc45ca52351246aff952d063f0.bin"],
  story: ["0b0f1ed991ef80d53f2e702abe500ee3.bin", "e511509da4305ceb05ebf43d173a75dc.bin", "faa27fe55ed22f9118efd27f29266bb9.bin", "02a5720e19bfddd6f8496dda63079f17.bin", "a910cf7fa390eab37e5a268583d62cf8.bin", "bbaf268ff4cf6bc96550507d7b6f11b4.bin", "e33d79a1ef38687837c0ba01d79c05d0.bin", "b56350b3cf88acb4bbcf2d96a1f9b0a6.bin", "26e51946f8d4c923a5117eaea52f7611.bin", "dcdad9de1523c03d1dfab4064a651061.bin", "6c82f74842a6c2191feb6e5c40c836e0.bin", "9f3935ec61297aaa78135d27b286aeae.bin", "e6ec993aa1e8d9010ee681adad032f96.bin", "2443ac132f35c4223d0a493e6fa76927.bin", "846901059c7c39a994d47d2521552c55.bin", "eac8d449bfc255fa23d7cbf4109fd446.bin", "cb45ac3aa0a107d2938c71a0c04efaea.bin", "37bb7e18e5be15f774d63b699c4f9a9e.bin", "fb1c013d9231bebef59de574d1ee5c06.bin", "baa9490ff8899d21913738f298ff926e.bin", "df46bc571204266eccbeff98a289234d.bin", "14e458c9b470d8f3a940f20b78852cfc.bin", "04053d3d4005fe75e2d3aa161090b687.bin", "1593a97df71d8c3ea9f0220d2e1965aa.bin"],
};
assert.equal(Object.values(hanamomoByDir).flat().length,39);
for (const [dir,files] of Object.entries(hanamomoByDir)) for (const file of files) {
  const path = "assets/event/"+dir+"/"+file;
  assert(folders["character story"].includes(file),file);
  assert.deepEqual(folders["story-meta"].json["story-paths.json"].storyPaths[file],[path],file);
  for (const suffix of ["","?v=sample"]) {
    assert.equal(redirected(host+path+suffix)?.action.redirect.extensionPath,
      "/locales/zh-CN/character%20story/"+file,file);
  }
  const wrongDir = dir === "story" ? "dscene" : "story";
  for (const url of [host+path+".bak",host+path+"1",host+path+"/extra",host+path+"%2Fextra",host+path+";v=sample",
    host+"assets/event/"+wrongDir+"/"+file,host.replace(".net/",".org/")+path,
    host.replace("ynnFQcGDLfaUcGhp","other")+path]) assert(!redirected(url),url);
}
assert(!redirected(host+"assets/event/dscene/00000000000000000000000000000000.bin"));
const inushoumaByDir = {
  dscene: ["fc60c94d2706c5ede479bc692cc0b774.bin", "c99978ef56ea511a5eeb261e085a84b4.bin"],
  hscene_r18: ["65df25756580be5cc4c5156ec42c2b80.bin", "87dc141839ca9d6ac5df2a3cfe53b8a8.bin"],
  story: ["2144b12ba3fef0bea4345fadc129023e.bin", "f411c7b5bd07008f1c7d57c8856fe166.bin", "9189891ab3cb269bf13b8f4ed1cb82ea.bin", "ac247210d12997dac4c1939294231635.bin", "7926c007369cee5efd8a28d920f06564.bin", "2de7476b7f45148bc28458131f094bc3.bin"],
};
assert.equal(Object.values(inushoumaByDir).flat().length,10);
for (const [dir,files] of Object.entries(inushoumaByDir)) for (const file of files) {
  const path = "assets/event/"+dir+"/"+file;
  assert(folders["character story"].includes(file),file);
  assert.deepEqual(folders["story-meta"].json["story-paths.json"].storyPaths[file],[path],file);
  for (const suffix of ["","?v=sample"]) {
    assert.equal(redirected(host+path+suffix)?.action.redirect.extensionPath,
      "/locales/zh-CN/character%20story/"+file,file);
  }
  const wrongDir = dir === "story" ? "dscene" : "story";
  for (const url of [host+path+".bak",host+path+"1",host+path+"/extra",host+path+"%2Fextra",host+path+";v=sample",
    host+"assets/event/"+wrongDir+"/"+file,host.replace(".net/",".org/")+path,
    host.replace("ynnFQcGDLfaUcGhp","other")+path]) assert(!redirected(url),url);
}
assert(!redirected(host+"assets/event/dscene/00000000000000000000000000000001.bin"));
const nerineNewYearByDir = {
  new: ["12b73d314734538ecd32671e08071cfa.bin"],
  story: ["0c425c7f39037916b6589f90bbf8bfc2.bin", "ad6d4a7853f5afb8e471861ddd2ebc48.bin", "618f82c6d7947a47e282de77852c8661.bin"],
  dscene: ["3dc004e47e5f1a6f7a674200dc1af37f.bin"],
  hscene_r18: ["c08ef84c7a0e4c6d06211e156e1829d8.bin"],
};
assert.equal(Object.values(nerineNewYearByDir).flat().length,6);
for (const [dir,files] of Object.entries(nerineNewYearByDir)) for (const file of files) {
  const path = "assets/event/"+dir+"/"+file;
  assert(folders["character story"].includes(file),file);
  assert.deepEqual(folders["story-meta"].json["story-paths.json"].storyPaths[file],[path],file);
  for (const suffix of ["","?v=sample"]) {
    assert.equal(redirected(host+path+suffix)?.action.redirect.extensionPath,
      "/locales/zh-CN/character%20story/"+file,file);
  }
  const wrongDir = dir === "story" ? "dscene" : "story";
  for (const url of [host+path+".bak",host+path+"1",host+path+"/extra",host+path+"%2Fextra",host+path+";v=sample",
    host+"assets/event/"+wrongDir+"/"+file,host.replace(".net/",".org/")+path,
    host.replace("ynnFQcGDLfaUcGhp","other")+path]) assert(!redirected(url),url);
}
assert(!redirected(host+"assets/event/new/00000000000000000000000000000001.bin"));
const added = "1234567890abcdef1234567890abcdef.bin";
const additional = {...folders,"character story":[...folders["character story"],added]};
const previous = rules;
failUpdate = true;
await assert.rejects(background.updateStoryRedirects(additional),/注册失败/);
assert.equal(rules,previous);
failUpdate = false;
await background.updateStoryRedirects(additional);
for (const section of ["","chapter/new/"]) assert(rules.some(rule=>applies(rule,host+"assets/event/"+section+added+"?v=1")));
await background.updateStoryRedirects(folders);
assert(!rules.some(rule=>applies(rule,host+"assets/event/"+added)));
const quotaFolders = {...folders,"character story":Array.from({length:1001},(_,i)=>i.toString(16).padStart(32,"0")+".bin")};
const beforeQuota = rules;
await assert.rejects(background.updateStoryRedirects(quotaFolders),/配额不足/);
assert.equal(rules,beforeQuota);

const thresholdRules = rules;
const outsideRedirects = Array.from({length:4000-storyFileCount},(_,id)=>({
  id:id+1,priority:1,action:{type:"redirect",redirect:{extensionPath:"/example"}},
  condition:{urlFilter:"|https://example.test/"+id+"|"},
}));
rules = [...thresholdRules,...outsideRedirects.slice(1)];
await background.updateStoryRedirects(folders);
assert.equal(warnings.length,0);
rules = [...thresholdRules,...outsideRedirects];
await background.updateStoryRedirects(folders);
assert.equal(warnings.length,1);
assert.equal(warnings[0][1].unsafe,4000);
assert.equal(warnings[0][1].count,4001);
rules = thresholdRules;

let periodic;
let stopped = false;
const handlers = new Map();
const context = vm.createContext({
  console,location:{origin:new URL(host).origin},document:{readyState:"complete"},
  queueMicrotask,
  setInterval(callback) { periodic=callback; return 1; },
  clearInterval() { stopped=true; },
  postMessage() {},
  addEventListener(name,callback) {
    if (!handlers.has(name)) handlers.set(name,[]);
    handlers.get(name).push(callback);
  },
});
vm.runInContext("window=globalThis",context);
const manifest = parse("manifest.json");
for (const file of manifest.content_scripts.filter(script=>script.world==="MAIN").flatMap(script=>script.js)) {
  vm.runInContext(read(file),context,{filename:file});
}
const ns = context.__FKG_L10N__;
const windowRef = vm.runInContext("window",context);
const message = (type,data={}) => {
  for (const handler of handlers.get("message")) handler({source:windowRef,origin:context.location.origin,data:{channel:"fkg-localization-v1",type,...data}});
};
const richSource = "<font color='red'>報酬</font>";
const richTarget = "<font color='red'>奖励</font>";
catalog.ui.htmlEntries[richSource] = richTarget;
ns.state.voiceSubtitles = catalog.voiceSubtitles;
message("catalog",catalog);
const firstCatalog = ns.state.catalog;
assert.equal(firstCatalog.voiceSubtitles, ns.state.voiceSubtitles);
message("catalog",{ ...catalog, voiceSubtitles: {} });
assert.equal(ns.state.catalog, firstCatalog);
assert.equal(ns.state.voiceSubtitles, catalog.voiceSubtitles);
message("font-ready",{status:"fallback"});
assert.equal(ns.state.fontReady,false);
message("font-ready",{status:"loaded"});
assert.equal(ns.state.fontReady,true);
for (const [id, owner, name, item, translatedItem] of [
  [103501001,"ジュズダマ","薏苡","ジュズダマ(4コマ劇場)","薏苡(4格剧场)"],
  [145101001,"ヘリオトロープ","天芥菜","ヘリオトロープ(4コマ劇場)","天芥菜(4格剧场)"],
  [142001001,"ネリネ","娜丽花","ネリネ　4コマ劇場","娜丽花　4格剧场"],
  [144405001,"ステラ","百可花","ステラ(4コマ劇場)","百可花(4格剧场)"],
  [150029001,"ゴジアオイ","午时葵","ゴジアオイ　4コマ劇場","午时葵　4格剧场"],
  [140901003,"シクラメン","仙客来","シクラメン(4コマ劇場)","仙客来(4格剧场)"],
  [142003001,"ヒガンバナ","彼岸花","ヒガンバナ　4コマ劇場スキン","彼岸花　4格剧场皮肤"],
  [154301003,"エノテラ","月见草","エノテラ(4コマ劇場)","月见草(4格剧场)"],
  [112001001,"スノードロップ","雪滴花","スノードロップ　4コマ劇場","雪滴花　4格剧场"],
  [141103001,"ラベンダー","薰衣草","ラベンダー　4コマ劇場スキン","薰衣草　4格剧场皮肤"],
  [119501002,"セルリア","新娘花","セルリア(4コマ劇場)","新娘花(4格剧场)"],
  [141003001,"サンカクサボテン","量天尺","サンカクサボテン(4コマ劇場)","量天尺(4格剧场)"],
  [160805001,"イソギク","矶菊","イソギク(4コマ劇場)","矶菊(4格剧场)"],
  [112601002,"アルストロメリア","六出花","アルストロメリア(4コマ劇場)","六出花(4格剧场)"],
  [120805002,"ヘレニウム","堆心菊","ヘレニウム(4コマ劇場)","堆心菊(4格剧场)"],
  [112801002,"オンシジューム","文心兰","オンシジューム(4コマ劇場)","文心兰(4格剧场)"],
  [140807001,"チョコレートコスモス","巧克力波斯菊","チョコレートコスモス　4コマ劇場","巧克力波斯菊　4格剧场"],
  [142503001,"ホトトギス","油点草","ホトトギス(4コマ劇場)","油点草(4格剧场)"],
  [160803002,"コオニタビラコ","稻槎菜","コオニタビラコ(4コマ劇場)","稻槎菜(4格剧场)"],
  [114705001,"ヒナソウ","美耳草","ヒナソウ(4コマ劇場)","美耳草(4格剧场)"],
  [110017001,"シギラリア","封印木","シギラリア　4コマ劇場スキン","封印木　4格剧场皮肤"],
  [141101001,"ミント","薄荷","ミント(4コマ劇場)","薄荷(4格剧场)"],
  [141301001,"ブルーロータス","蓝睡莲","ブルーロータス(4コマ劇場)","蓝睡莲(4格剧场)"],
  [116003003,"ハツユキソウ","初雪草","ハツユキソウ(4コマ劇場)","初雪草(4格剧场)"],
  [131913001,"ハナモモ","花桃","ハナモモ(4コマ劇場)","花桃(4格剧场)"],
  [136905002,"メコノプシス","绿绒蒿","メコノプシス(4コマ劇場)","绿绒蒿(4格剧场)"],
  [131909001,"ユキヤナギ","珍珠绣线菊","ユキヤナギ(4コマ劇場)","珍珠绣线菊(4格剧场)"],
  [154901001,"サンゴバナ","珊瑚花","サンゴバナ　4コマ劇場スキン","珊瑚花　4格剧场皮肤"],
]) {
  const profile = ns.state.catalog.characters.find(({ masterCharacterIds }) => masterCharacterIds?.includes(id));
  assert.equal(profile?.displayName,`${name}(4格剧场)`);
  assert.equal(ns.api.translateCharacterSkinName(owner,"4コマ劇場"),"4格剧场");
  assert.equal(ns.api.getItemTranslation(item),translatedItem);
}
for (const br of ["<br/>", "\n", ""]) {
  assert.equal(ns.api.getItemTranslation(`シクラメン「ハロウィン　${br}セクシー」スキンパック`), `仙客来「万圣节　${br}性感」皮肤礼包`);
  assert.equal(ns.api.getItemTranslation(`イソギク「クリスマス　${br}セクシー」スキンパック`), `矶菊「圣诞　${br}性感」皮肤礼包`);
  assert.equal(ns.api.getItemTranslation(`期間限定！${br}オンシジューム${br}ガルシンスキン${br}パック`), `限时！${br}文心兰${br}少女交响曲皮肤${br}礼包`);
  assert.equal(ns.api.getItemTranslation(`復刻オンシジューム特別スキン${br}パック「ガルシンスキン」`), `复刻文心兰特别皮肤${br}礼包「少女交响曲皮肤」`);
  assert.equal(ns.api.getItemTranslation(`団長補佐任命権パック${br}「シクラメン(黄金の加護)」`), `团长辅佐任命权礼包${br}「仙客来(黄金加护)」`);
}
assert.equal(ns.api.getItemTranslation("ヒガンバナ団長補佐任命権"),"团长辅佐任命权（彼岸花）");
assert.equal(ns.api.getItemTranslation("サフラン 私服スキン"), "番红花 便服皮肤");
assert.equal(ns.api.translateCharacterSkinName("オンシジューム","ガールズシンフォニー"),"少女交响曲");
assert.equal(ns.api.getItemTranslation("オンシジューム　ガルシンスキン"),"文心兰　少女交响曲皮肤");
assert.equal(ns.api.getItemTranslation("コオニタビラコ クリスマススキン"), "稻槎菜 圣诞皮肤");
for (const type of ["A", "S"]) {
  assert.equal(ns.api.getItemTranslation("シギラリア(霧の世界" + type + ")"), "封印木(雾世界" + type + ")");
}
assert.equal(ns.api.getItemTranslation("メコノプシス　すれ違う少女スキン"), "绿绒蒿　擦肩而过的少女皮肤");
for (const id of [136905001, 136905002]) {
  const skin = meconopsisProfiles.find(p => p.masterCharacterIds.includes(id));
  assert.equal(skin.loginBonusReview[0].audioResource, "c/136905/fkg_loginbonus");
  assert.equal(skin.loginBonusEntries, undefined);
}
assert.equal(ns.api.getItemTranslation("クコ(不死のあやかし)"), "枸杞(不死妖灵)");
const kukoSpirit = kukoProfiles.find(p => p.masterCharacterIds.includes(165601001));
assert.equal(kukoSpirit.loginBonusReview[0].association, "direct-audio");
const inushoumaAlt = inushoumaProfiles.find(p => p.masterCharacterIds.includes(142913000));
assert.equal(inushoumaAlt.loginBonusReview[0].audioResource, "c/142913/fkg_loginbonus");
assert.equal(inushoumaAlt.loginBonusEntries, undefined);
assert.deepEqual(Array.from(suirenProfiles.find(p => p.variant === "パラレル学園").masterCharacterIds), [121301001, 121301002, 121301003]);
for (const [skinId, baseId] of [[121310000, 121309], [121314000, 121313]]) {
  const alt = suirenProfiles.find(p => p.masterCharacterIds.includes(skinId));
  assert.equal(alt.loginBonusReview[0].audioResource, "c/" + baseId + "/fkg_loginbonus");
  assert.equal(alt.loginBonusEntries, undefined);
}
assert.equal(ns.api.getItemTranslation("ワレモコウ(4コマ劇場)"), "地榆(4格剧场)");
assert.equal(ns.api.getItemTranslation("アプリコット　4コマ劇場スキン"), "杏　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("ツツジ　巻き込まれた少女スキン"), "杜鹃　卷入风波的少女皮肤");
assert.equal(ns.api.getItemTranslation("シュウメイギク「ハロウィン　<br/>セクシー」スキンパック"), "秋明菊「万圣节　<br/>性感」皮肤礼包");
const tsutsujiSkin = tsutsujiProfiles.find(p => p.masterCharacterIds.includes(134203001));
assert.deepEqual(Array.from(tsutsujiSkin.masterCharacterIds), [134203001, 134203002]);
assert.equal(tsutsujiSkin.loginBonusReview[0].audioResource, "c/134203/fkg_loginbonus");
assert.equal(tsutsujiSkin.loginBonusEntries, undefined);
assert.equal(ns.api.getItemTranslation("ガンライコウ(4コマ劇場)"), "雁来红(4格剧场)");
assert.equal(ns.api.getItemTranslation("スターグラス(4コマ劇場)"), "星光草(4格剧场)");
assert.equal(ns.api.getItemTranslation("スターグラス(霧の世界A)"), "星光草(雾世界A)");
assert.equal(ns.api.getItemTranslation("スターグラス(霧の世界SS)"), "星光草(雾世界SS)");
assert.equal(ns.api.getItemTranslation("タッカ・シャントリエリ　4コマ劇場スキン"), "箭根薯　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("デンドロビウム(4コマ劇場)"), "石斛兰(4格剧场)");
assert.equal(ns.api.getItemTranslation("アブラナ(4コマ劇場)"), "油菜(4格剧场)");
assert.equal(suisenProfiles.find(p => p.variant === "エゴイズムの水着").entries["オータリスティア"], "圣堂之缚");
assert.equal(ns.api.getItemTranslation("ゼラニウム(4コマ劇場)"), "天竺葵(4格剧场)");
assert.equal(ns.api.getItemTranslation("ブプレウルム　4コマ劇場スキン"), "圆叶柴胡　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("チコレ(4コマ劇場)"), "栽培菊苣(4格剧场)");
assert.equal(ns.api.getItemTranslation("チシャ(水着　セクシー)"), "莴苣(泳装　性感)");
assert.equal(ns.api.getItemTranslation("セントポーリア(4コマ劇場)"), "非洲紫罗兰(4格剧场)");
assert.equal(ns.api.getItemTranslation("チコレ　4コマ劇場スキン"), "栽培菊苣　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("セントポーリア　4コマ劇場スキン"), "非洲紫罗兰　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("チシャ「水着　セクシー」<br/>スキンパック"), "莴苣「泳装　性感」<br/>皮肤礼包");
assert.equal(ns.api.getItemTranslation("復刻チシャ「水着　セクシー」<br/>スキンパック"), "复刻莴苣「泳装　性感」<br/>皮肤礼包");
assert.equal(ns.api.getItemTranslation("チシャ「水着　セクシー」\nスキンパック"), "莴苣「泳装　性感」\n皮肤礼包");
assert.equal(ns.api.getItemTranslation("復刻チシャ「水着　セクシー」\nスキンパック"), "复刻莴苣「泳装　性感」\n皮肤礼包");
assert.equal(ns.api.getItemTranslation("チシャ「水着　セクシー」スキンパック"), "莴苣「泳装　性感」皮肤礼包");
assert.equal(ns.api.getItemTranslation("復刻チシャ「水着　セクシー」スキンパック"), "复刻莴苣「泳装　性感」皮肤礼包");
assert.deepEqual([...geraniumProfiles].map(p => p.entries["リゼラメル"]).filter(Boolean), ["绯葵叠影", "绯葵叠影"]);
assert.equal(ns.api.getItemTranslation("クロユリ(4コマ劇場)"), "黑百合(4格剧场)");
assert.equal(ns.api.getItemTranslation("クロユリ　4コマ劇場スキン"), "黑百合　4格剧场皮肤");
assert.equal(chishaProfiles.find(p => p.variant === "水着").entries["マーレヴィア・スラシア"], "沧海·逐浪斩");
assert.ok(umeProfiles.every(p => !p.masterCharacterIds.includes(130071)));
assert.equal(ns.api.getItemTranslation("クルクマ(4コマ劇場)"), "姜荷花(4格剧场)");
assert.equal(ns.api.getItemTranslation("オジギソウ　4コマ劇場"), "含羞草　4格剧场");
assert.equal(ns.api.getItemTranslation("クルクマ　4コマ劇場スキン"), "姜荷花　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("オジギソウ　4コマ劇場スキン"), "含羞草　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("オジギソウ(クリスマス)の技花"), "含羞草(圣诞节)的技花");
assert.equal(ns.api.getItemTranslation("オジギソウ(クリスマス)の装花"), "含羞草(圣诞节)的装花");
assert.equal(ns.api.getItemTranslation("カウスリップ(メイド)の技花"), "黄花九轮草(女仆)的技花");
assert.equal(ns.api.getItemTranslation("カウスリップ(メイド)の装花"), "黄花九轮草(女仆)的装花");
assert.equal(ns.api.getItemTranslation("タラゴンの技花"), "龙蒿的技花");
assert.equal(ns.api.getItemTranslation("タラゴンの装花"), "龙蒿的装花");
assert.equal(ns.api.getItemTranslation("カルダミネ・リラタの技花"), "水田碎米荠的技花");
assert.equal(ns.api.getItemTranslation("カルダミネ・リラタの装花"), "水田碎米荠的装花");
assert.equal(hoshikujakuProfiles.find(p => p.skinNames).loginBonusReview[0].association, "client-resolved-audio");
assert.equal(ns.api.getItemTranslation("パープルパンジー　バナナスキン"), "紫花三色堇　香蕉皮肤");
assert.equal(ns.api.getItemTranslation("パープルパンジー(4コマ劇場)"), "紫花三色堇(4格剧场)");
assert.equal(ns.api.getItemTranslation("ジャスミン(4コマ劇場)"), "茉莉(4格剧场)");
assert.equal(ns.api.getItemTranslation("パープルパンジー　4コマ劇場スキン"), "紫花三色堇　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("ジャスミン　4コマ劇場スキン"), "茉莉　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("ヨウラクボタンの技花"), "荷包牡丹的技花");
assert.equal(ns.api.getItemTranslation("ヨウラクボタンの装花"), "荷包牡丹的装花");
assert.equal(ns.api.getItemTranslation("エーデルワイス(4コマ劇場)"), "雪绒花(4格剧场)");
assert.equal(ns.api.getItemTranslation("ブラックバッカラ(4コマ劇場)"), "黑巴卡拉(4格剧场)");
assert.equal(ns.api.getItemTranslation("シンビジューム(4コマ劇場)"), "大花蕙兰(4格剧场)");
assert.equal(ns.api.getItemTranslation("スノーフレーク(4コマ劇場)"), "雪片莲(4格剧场)");
assert.equal(ns.api.getItemTranslation("エーデルワイス　4コマ劇場スキン"), "雪绒花　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("ブラックバッカラ　4コマ劇場スキン"), "黑巴卡拉　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("シンビジューム　4コマ劇場スキン"), "大花蕙兰　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("スノーフレーク　4コマ劇場スキン"), "雪片莲　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("ブラックバッカラ(イースター)の技花"), "黑巴卡拉(复活节)的技花");
assert.equal(ns.api.getItemTranslation("ブラックバッカラ(イースター)の装花"), "黑巴卡拉(复活节)的装花");
assert.equal(ns.api.getItemTranslation("シンビジューム(バレンタイン)の技花"), "大花蕙兰(情人节)的技花");
assert.equal(ns.api.getItemTranslation("シンビジューム(バレンタイン)の装花"), "大花蕙兰(情人节)的装花");
assert.equal(ns.api.getItemTranslation("エーデルワイスの技花"), "雪绒花的技花");
assert.equal(ns.api.getItemTranslation("エーデルワイスの装花"), "雪绒花的装花");
assert.equal(ns.api.getItemTranslation("ギンラン(4コマ劇場)"), "银兰(4格剧场)");
assert.equal(ns.api.getItemTranslation("エノコログサ　4コマ劇場"), "狗尾草　4格剧场");
assert.equal(ns.api.getItemTranslation("ジャーマンアイリス(4コマ劇場)"), "德国鸢尾(4格剧场)");
assert.equal(ns.api.getItemTranslation("ギンラン　4コマ劇場スキン"), "银兰　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("エノコログサ　4コマ劇場スキン"), "狗尾草　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("ジャーマンアイリス　4コマ劇場スキン"), "德国鸢尾　4格剧场皮肤");
for (const skill of ["DUGS！", "D’s HNSP！", "D.I.S.T！"]) assert.equal(ns.api.transform(skill), skill);
assert.equal(ns.api.transform("スプエラスフィア"), "夏祭·流彩飞球");
assert.equal(ns.api.getItemTranslation("ゲッカビジン(4コマ劇場)"), "昙花(4格剧场)");
assert.equal(ns.api.getItemTranslation("ゲッカビジン　4コマ劇場スキン"), "昙花　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("エピデンドラム(新春)の技花"), "树兰(新春)的技花");
assert.equal(ns.api.getItemTranslation("エピデンドラム(新春)の装花"), "树兰(新春)的装花");
assert.equal(ns.api.getItemTranslation("モミジ(水着)の技花"), "枫叶(泳装)的技花");
assert.equal(ns.api.getItemTranslation("モミジ(水着)の装花"), "枫叶(泳装)的装花");
assert.equal(ns.api.transform("マルチプルワーキャッツ"), "多重猫影袭");
assert.equal(ns.api.transform("ゲルマニオンファイヤー"), "日耳曼烈焰魔球");
assert.equal(ns.api.transform("クロスブラストイグザ"), "十字爆裂·伊格扎");
assert.equal(ns.api.getItemTranslation("バイカモ(ハロウィン)の技花"), "梅花藻(万圣节)的技花");
assert.equal(ns.api.getItemTranslation("バイカモ(ハロウィン)の装花"), "梅花藻(万圣节)的装花");
assert.equal(ns.api.getItemTranslation("ワルナスビ(ハロウィン)の技花"), "刺萼龙葵(万圣节)的技花");
assert.equal(ns.api.getItemTranslation("ワルナスビ(ハロウィン)の装花"), "刺萼龙葵(万圣节)的装花");
assert.equal(ns.api.getItemTranslation("ストレプトカーパス(ハロウィン)の技花"), "海角樱草(万圣节)的技花");
assert.equal(ns.api.getItemTranslation("ストレプトカーパス(ハロウィン)の装花"), "海角樱草(万圣节)的装花");
assert.equal(ns.api.getItemTranslation("アルテミシア(クリスマス)の技花"), "艾蒿(圣诞节)的技花");
assert.equal(ns.api.getItemTranslation("アルテミシア(クリスマス)の装花"), "艾蒿(圣诞节)的装花");
for (const id of [125611000, 125612000]) {
  const skin = warunasubiProfiles.find(p => p.masterCharacterIds.includes(id));
  assert.equal(skin.loginBonusReview[0].association, "client-resolved-audio");
  assert.deepEqual(skin.loginBonusVoiceEntries, warunasubiProfiles.find(p => p.masterCharacterIds.includes(125611)).loginBonusVoiceEntries);
}
assert.equal(ns.api.getItemTranslation("ビバーナムの技花"), "荚蒾的技花");
assert.equal(ns.api.getItemTranslation("ビバーナムの装花"), "荚蒾的装花");
assert.equal(ns.api.getItemTranslation("ビバーナム(ベイサボール)の技花"), "荚蒾(海湾球)的技花");
assert.equal(ns.api.getItemTranslation("ビバーナム(ベイサボール)の装花"), "荚蒾(海湾球)的装花");
assert.equal(ns.api.getItemTranslation("アンゼリカの技花"), "欧白芷的技花");
assert.equal(ns.api.getItemTranslation("アンゼリカの装花"), "欧白芷的装花");
assert.equal(ns.api.getItemTranslation("ビバーナム(4コマ劇場)"), "荚蒾(4格剧场)");
assert.equal(ns.api.getItemTranslation("クマツヅラ(4コマ劇場)"), "马鞭草(4格剧场)");
assert.equal(ns.api.getItemTranslation("クマツヅラ(クリスマス　セクシー)"), "马鞭草(圣诞　性感)");
assert.equal(ns.api.getItemTranslation("ビバーナム　4コマ劇場スキン"), "荚蒾　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("クマツヅラ　4コマ劇場スキン"), "马鞭草　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("クマツヅラ「クリスマス　<br/>セクシー」スキンパック"), "马鞭草「圣诞　<br/>性感」皮肤礼包");
assert.equal(ns.api.getItemTranslation("クマツヅラ「クリスマス　\nセクシー」スキンパック"), "马鞭草「圣诞　\n性感」皮肤礼包");
assert.equal(ns.api.getItemTranslation("クマツヅラ「クリスマス　セクシー」スキンパック"), "马鞭草「圣诞　性感」皮肤礼包");
for (const [ja, zh] of [["ゴデチア", "别春花"], ["コムギ(クリスマス)", "小麦(圣诞节)"], ["レインボーローズ", "彩虹玫瑰"], ["バイカソウ", "梅花草"], ["スキラ", "地中海蓝钟花"]]) {
  for (const suffix of ["技花", "装花"]) {
    assert.equal(catalog.ui.materialEntries[ja + "の" + suffix], zh + "的" + suffix);
    assert.equal(ns.api.getItemTranslation(ja + "の" + suffix), zh + "的" + suffix);
  }
}
for (const [ja, zh] of [["レインボーローズ", "彩虹玫瑰"], ["バイカソウ", "梅花草"]]) {
  for (const suffix of ["封印石", "再封石"]) assert.equal(ns.api.getItemTranslation(ja + "の" + suffix), zh + suffix);
}
for (const [ja, zh] of [["コイソリハ隊", "三鸢一柳菊小队"], ["ベリーズ", "莓莓队"]]) {
  assert.equal(ns.api.transform(ja), zh);
  for (const entries of [catalog.ui.leaderCard.titles, ...thirdTierProfiles.map(p => p.entries)]) {
    for (const [source, translation] of Object.entries(entries)) {
      if (source.includes(ja)) assert.ok(translation.includes(zh), source);
    }
  }
}
assert.equal(ns.api.getMissionEntry("第75問　コイソリハ隊のメンバーで、〇〇が好きな花騎士は？"), "第75题　三鸢一柳菊小队里喜欢〇〇的是谁？");
for (const suffix of ["技花", "装花"]) {
  assert.equal(ns.api.getItemTranslation("サカキの" + suffix), "杨桐的" + suffix);
  assert.equal(ns.api.getItemTranslation("プルモナリアの" + suffix), "肺草的" + suffix);
}
assert.equal(ns.api.getItemTranslation("プルモナリアの封印石"), "肺草封印石");
for (const suffix of ["技花", "装花"]) {
  assert.equal(ns.api.getItemTranslation("カヤナの" + suffix), "爵床的" + suffix);
  assert.equal(ns.api.getItemTranslation("ディアスキアの" + suffix), "双距花的" + suffix);
  assert.equal(ns.api.getItemTranslation("ラークスパー(ハロウィン)の" + suffix), "飞燕草(万圣节)的" + suffix);
}
assert.equal(ns.api.getItemTranslation("センニチコウ(4コマ劇場)"), "千日红(4格剧场)");
assert.equal(ns.api.getItemTranslation("ヤマブキ　4コマ劇場スキン"), "棣棠花　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("サクランボ(4コマ劇場)"), "樱桃(4格剧场)");
assert.equal(ns.api.getItemTranslation("ディプラデニア ウェディングドレススキン"), "飘香藤 婚纱皮肤");
assert.equal(ns.api.getItemTranslation("ディプラデニアの技花"), "飘香藤的技花");
assert.equal(ns.api.getItemTranslation("ディプラデニアの装花"), "飘香藤的装花");
assert.equal(ns.api.getItemTranslation("ディプラデニアの封印石"), "飘香藤封印石");
assert.equal(ns.api.getItemTranslation("レッドジンジャー(4コマ劇場)"), "红姜花(4格剧场)");
assert.equal(ns.api.getItemTranslation("オトメユリ(4コマ劇場)"), "少女百合(4格剧场)");
assert.equal(ns.api.getItemTranslation("イチゴ(4コマ劇場)"), "草莓(4格剧场)");
assert.equal(ns.api.getItemTranslation("コスモス(4コマ劇場)"), "大波斯菊(4格剧场)");
assert.equal(ns.api.getItemTranslation("トウガラシ　4コマ劇場"), "辣椒　4格剧场");
assert.equal(ns.api.getItemTranslation("バニーカクタス(4コマ劇場)"), "白桃扇仙人掌(4格剧场)");
assert.equal(ns.api.getItemTranslation("ヒスイカズラ　4コマ劇場スキン"), "翡翠葛　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("ネコヤナギ　4コマ劇場"), "细柱柳　4格剧场");
assert.equal(ns.api.getItemTranslation("ポトス「バニー」スキン常設パック"), "绿萝「兔女郎」皮肤常驻礼包");
assert.equal(ns.api.getItemTranslation("オーニソガラム(4コマ劇場)"), "白花虎眼万年青(4格剧场)");
assert.equal(ns.api.getItemTranslation("イオノプシジウム(4コマ劇場)"), "钻石花(4格剧场)");
assert.equal(ns.api.getItemTranslation("ゴデチア(4コマ劇場)"), "别春花(4格剧场)");
assert.equal(ns.api.getItemTranslation("グロリオサ　4コマ劇場"), "嘉兰　4格剧场");
for (const skin of [...viburnumProfiles, ...verbenaProfiles].filter(p => p.skinNames)) {
  assert.equal(skin.loginBonusReview[0].association, "candidate-base-fallback");
  assert.equal(skin.loginBonusVoiceEntries, undefined);
}
const plumeriaAlt = plumeriaProfiles.find(p => p.masterCharacterIds.includes(125007000));
assert.equal(plumeriaAlt.loginBonusReview[0].audioResource, "c/125007/fkg_loginbonus");
assert.equal(plumeriaAlt.loginBonusEntries, undefined);
const dressedUpSnow = hatsuyukisouProfiles.find(p => p.masterCharacterIds.includes(116003000));
assert.equal(dressedUpSnow.loginBonusReview[0].audioResource, "c/116003000/fkg_loginbonus");
assert.equal(dressedUpSnow.loginBonusReview[0].association, "direct-audio");
assert.equal(ns.api.getItemTranslation("ハツユキソウ(おめかし)"), "初雪草(盛装)");
assert.equal(ns.api.getItemTranslation("ハツユキソウ ウェディングドレススキン"), "初雪草 婚纱皮肤");
assert.equal(ns.api.getItemTranslation("ハツユキソウ(チーパオ)"), "初雪草(旗袍)");
const koonitabirakoAlternate = koonitabirakoProfiles.find(p => p.masterCharacterIds.includes(160825000));
assert.equal(koonitabirakoAlternate.loginBonusReview[0].audioResource, "c/160825/fkg_loginbonus");
assert.equal(koonitabirakoAlternate.loginBonusEntries, undefined);
assert.equal(ns.api.getItemTranslation("イフェイオン(ミリロリ)"), "春星韭(军装洛丽塔)");
const ipheionChristmasSkin = ipheionProfiles.find(p => p.masterCharacterIds.includes(132015001));
assert.equal(ipheionChristmasSkin.loginBonusReview[0].audioResource, "c/132015/fkg_loginbonus");
assert.equal(ipheionChristmasSkin.loginBonusEntries, undefined);
assert.ok(ipheionChristmasSkin.entries["パテシア・オブ・ホーリス"]);
assert.ok(ipheionProfiles.find(p => p.masterCharacterIds.includes(132015)).entries["高速回転ラディアカット"]);
assert.deepEqual(Array.from(saffronProfiles.find(p => p.variant === "私服").masterCharacterIds), [110403001,110403002]);
for (const id of [162909000,462909000]) {
  const skin = kitsunenobotanProfiles.find(p => p.masterCharacterIds.includes(id));
  assert.equal(skin.displayName, "狐牡丹(情人节·其他版本)");
  assert.equal(skin.loginBonusReview[0].audioResource, "c/162909/fkg_loginbonus");
  assert.equal(skin.loginBonusEntries, undefined);
}
for (const suffix of ["技花", "装花"]) {
  assert.equal(ns.api.getItemTranslation("アキレア(監獄島)の" + suffix), "蓍草(监狱岛)的" + suffix);
  assert.equal(ns.api.getItemTranslation("セントポーリア(きぐるみ)の" + suffix), "非洲紫罗兰(玩偶服)的" + suffix);
  assert.equal(ns.api.getItemTranslation("ゼラニウムの" + suffix), "天竺葵的" + suffix);
  assert.equal(ns.api.getItemTranslation("デュランタの" + suffix), "假连翘的" + suffix);
  assert.equal(ns.api.getItemTranslation("デンドロビウム(バレンタイン)の" + suffix), "石斛兰(情人节)的" + suffix);
  assert.equal(ns.api.getItemTranslation("デンドロビウム(憧れ)の" + suffix), "石斛兰(憧憬)的" + suffix);
  assert.equal(ns.api.getItemTranslation("アイビー(水着)の" + suffix), "常春藤(泳装)的" + suffix);
  assert.equal(ns.api.getItemTranslation("キツネノボタンの" + suffix), "狐牡丹的" + suffix);
  assert.equal(ns.api.getItemTranslation("サフラン(ジューンブライド)の" + suffix), "番红花(六月新娘)的" + suffix);
  assert.equal(ns.api.getItemTranslation("ヘレニウム(ジューンブライド)の" + suffix), "堆心菊(六月新娘)的" + suffix);
  assert.equal(ns.api.getItemTranslation("イフェイオンの" + suffix), "春星韭的" + suffix);
  assert.equal(ns.api.getItemTranslation("イフェイオン(メイド)の" + suffix), "春星韭(女仆)的" + suffix);
  assert.equal(ns.api.getItemTranslation("オンシジューム(バレンタイン)の" + suffix), "文心兰(情人节)的" + suffix);
  assert.equal(ns.api.getItemTranslation("コオニタビラコの" + suffix), "稻槎菜的" + suffix);
  assert.equal(ns.api.getItemTranslation("ラベンダーの" + suffix), "薰衣草的" + suffix);
  assert.equal(ns.api.getItemTranslation("セルリア(きぐるみ)の" + suffix), "新娘花(玩偶服)的" + suffix);
}
for (const { abilities = [], skinNames = {}, baseName } of [...new Set([...additionalNewYearProfiles, ...worldFlowerProfiles]), ...outerKnightProfiles, ...firstTierProfiles, ...secondTierProfiles, ...thirdTierProfiles]) {
  for (const [source, translation] of abilities) {
    assert.equal(ns.api.translateRichText(source, undefined, true),translation,source);
    assert.equal(ns.api.numbers(source),ns.api.numbers(translation),source);
  }
  for (const [source, translation] of Object.entries(skinNames)) {
    assert.equal(ns.api.translateCharacterSkinName(baseName,source),translation,source);
  }
}
assert.equal(ns.api.chineseFont,'"Noto Sans SC"');
for (const file of readdirSync(new URL("src/",root),{recursive:true}).filter(path=>/\.(?:js|css|html)$/iu.test(path))) {
  const content = read("src/"+file.replaceAll("\\","/"));
  assert.doesNotMatch(content,/Microsoft YaHei|微软雅黑/iu,file);
  for (const line of content.split(/\r?\n/u).filter(line=>line.includes("Noto Sans SC"))) {
    assert.match(line,/"Noto Sans SC"(?=['"]?;)/u,file);
  }
}
assert.match(read("src/hooks/input-hint.css"),/font-family: "Noto Sans SC";/u);
assert.equal(ns.api.transform("無効化"),"禁用");
assert.equal(ns.api.transform("力の指輪+10"), "力量戒指+10");
assert.equal(ns.api.transform("Re:護姫の腕輪EX ×2個"), "Re:护姬手镯 EX ×2 个");
assert.equal(ns.api.transform("戦闘中、自身の防御時のダメージ軽減率が8%上昇　\n※他アビリティとの組み合わせで軽減率は最大+20%まで上昇可能"),
  "战斗中，自身防御时的伤害减免率提升 8%。\n※与其他能力叠加时，减免率最多提升 +20%。");
assert.equal(ns.api.transform("攻撃力+208  防御力+39"), "攻击力 +208  防御力 +39");
assert.equal(ns.api.transform("攻撃力+421  防御力+252"), "攻击力 +421  防御力 +252");
assert.equal(ns.api.transform("尊き赤の首飾り"), "尊贵赤红项链");
assert.equal(ns.api.transform("陽光と深緑の耳飾り"), "阳光与深绿耳饰");
assert.equal(ns.api.transform("戦闘中、自身を含む斬属性の3人の防御発動率が2％上昇"),
  "战斗中，包括自身在内的 3 名斩属性队员的防御发动率提升 2%。");
assert.equal(ns.api.transform("戦闘中、自身を含む3人のボスに対して与えるダメージが2%上昇"),
  "战斗中，包括自身在内的 3 名队员对首领造成的伤害提升 2%。");
assert.equal(ns.api.transform("天然キノコの指輪"), "野生蘑菇戒指");
assert.equal(ns.api.transform("雪解と芽吹の指輪(深い森)"), "雪融萌芽戒指（深林）");
assert.equal(ns.api.transform("ほっぺの絆創膏"), "贴在脸颊上的创可贴");
assert.equal(ns.api.transform("[自身]100%の確率で迎撃4倍\n[自身]攻撃力上昇：10%"),
  "［自身］有 100% 的概率发动 4 倍迎击。\n［自身］攻击力提升 10%。");
assert.equal(ns.api.transform("[自身]ターン経過に応じ、攻撃力上昇:5%(10ターンで最大)"),
  "［自身］攻击力每回合提升 5%，10 回合达到上限。");
assert.equal(ns.api.transform("舞い散る桜の指輪(深い森)"), "纷飞樱花戒指（深林）");
assert.equal(ns.api.transform("[自身]100%の確率で迎撃5倍\n[自身]攻撃力上昇:30%"),
  "［自身］有 100% 的概率发动 5 倍迎击。\n［自身］攻击力提升 30%。");
assert.equal(ns.api.transform("   [自身]攻撃属性追加：雪原の力  攻:+1%  防:+1%\n[ウィンターローズ]の花騎士が装備したときのみ[雪原の力]が発動する\n"),
  "\u2002\u2002\u2002[自身]追加攻击属性：雪原之力  攻:+1%  防:+1%\n仅由[冬之蔷薇]的花骑士装备时发动[雪原之力]\n");
assert.equal(ns.api.transform("[自身]攻撃属性追加：深い森の力\nリリィウッド所属の花騎士が装備した時、\nHP+0%  攻撃力+2%  防御力+3%\n"),
  "[自身]追加攻击属性：深林之力\n由百合树的花骑士装备时，\nHP+0%  攻击力+2%  防御力+3%\n");
const equipmentSetNote = "セット効果を持つ装備はその属性と装備者の所属国家との一致の際に1として\nカウントされ、それぞれ10、15、25カウントでセット効果が発動する。\nその効果はそのセット効果の条件を満たす装備者のみが受ける。";
const worldEquipmentPrefix = "   [自身]攻撃属性追加：雪原の力  攻撃力:+1%  防御力:+1%\n[ウィンターローズ]の花騎士が装備したときのみ[雪原の力]が発動する";
assert.equal(ns.api.transform(worldEquipmentPrefix + "\n\n" + equipmentSetNote),
  "\u2002\u2002\u2002[自身]追加攻击属性：雪原之力  攻击力:+1%  防御力:+1%\n仅由[冬之蔷薇]的花骑士装备时发动[雪原之力]\n\n" + ns.api.transform(equipmentSetNote));
const exclusiveEffect = "戦闘中、自身の属性と同じパーティメンバーの攻撃力と防御力が2%上昇";
const exclusiveRestriction = "\n※ネリネのみ装備可\n※異なる衣装のネリネには装備できません\n※装備合成の素材として選択不可";
const deepWoodsEquipment = "   [自身]攻撃属性追加：深い森の力  HP:+20%  攻撃力:+5%  防御力:+10%\n[リリィウッド]の花騎士が装備したときのみ[深い森の力]が発動する\n";
const localizedDeepWoods = "\u2002\u2002\u2002[自身]追加攻击属性：深林之力  HP:+20%  攻击力:+5%  防御力:+10%\n仅由[百合树]的花骑士装备时发动[深林之力]\n";
assert.equal(ns.api.transform(exclusiveEffect + "\n" + deepWoodsEquipment),
  ns.api.transform(exclusiveEffect) + "\n" + localizedDeepWoods);
assert.equal(ns.api.transform(deepWoodsEquipment + exclusiveEffect + exclusiveRestriction),
  localizedDeepWoods + ns.api.transform(exclusiveEffect + exclusiveRestriction));
const untranslatedEquipment = exclusiveEffect + exclusiveRestriction.replaceAll("ネリネ", "未収録の花騎士");
ns.api.otherEntityText.add(untranslatedEquipment);
assert.equal(ns.api.transform(deepWoodsEquipment + untranslatedEquipment), deepWoodsEquipment + untranslatedEquipment);
ns.api.otherEntityText.delete(untranslatedEquipment);
assert.equal(ns.api.transform("忍耐力の耳飾り"), "忍耐力的耳饰");
assert.equal(ns.api.transform("恥じらいの耳飾り"), "羞怯的耳饰");
assert.equal(ns.api.transform("豊かさに恵まれる耳飾り"), "天赐丰盈的耳饰");
assert.equal(ns.api.transform("思慮深い耳飾り"), "深思熟虑的耳饰");
for (const name of ["力の指輪+11", "未収録の耳飾り"]) {
  assert.equal(ns.api.transform(name), name);
}
assert.equal(ns.api.transform("光華祭総合1等の花冠"), "光华祭总榜第1名花冠");
assert.equal(ns.api.transform("装備所持枠を増やしますか？"),"要扩充装备容量吗？");
assert.equal(ns.api.transform("あと11日"),"剩11天");
assert.equal(ns.api.transform("あと 10日 12/7メンテナンスまで"),"剩10天（12/7维护前）");
assert.equal(ns.api.transform("あと  2時間  5分  11/27メンテナンスまで"),"剩2小时5分（11/27维护前）");
assert.equal(ns.api.transform("あと  1分 11/27メンテナンスまで"),"剩1分（11/27维护前）");
assert.equal(ns.api.transform("あと  2時間  5分 "),"剩2小时5分 ");
for (const date of ["12/1","12/16","2/1","13/2","１２／１"]) {
  assert.equal(ns.api.transform("あと 2日 "+date+"に勲章報酬リセット"),"剩2天（"+date+"重置勋章奖励）");
}
for (const date of ["13/1","13/01","１３／１"]) {
  assert.equal(ns.api.transform("あと 2日 "+date+"に勲章報酬リセット"),"剩2天（1/1重置勋章奖励）");
}
assert.equal(ns.api.transform("あと 2日 13/1メンテナンスまで"),"剩2天（13/1维护前）");
assert.equal(ns.api.translateWhaleText('未収録の説明'),'未収録の説明');
assert.equal(ns.api.translateWhaleText("マンタ=レイ"), "蝠鲼射线");
assert.equal(ns.api.transform("マンタ=レイ"), "マンタ=レイ");
assert.equal(ns.api.translateWhaleText("戦闘中、クジラ艇の弱点属性の敵に対するダメージが25%上昇する"),
  "战斗中，鲸鱼艇对弱点属性敌人造成的伤害提升25%");
assert.equal(ns.api.translateWhaleText("戦闘中、クジラ艇のクリティカル攻撃発生率を15%上昇させる\n※他アビリティとの組み合わせで発生率は最大80%まで上昇可能"),
  "战斗中，鲸鱼艇暴击率提高15%\n※与其他能力叠加时，暴击率最高可达80%");
for (const multiplier of ["1.1", "2"]) {
  assert.equal(ns.api.translateWhaleText(`敵全体に${multiplier}倍のダメージを与える`), `对敌方全体造成${multiplier}倍伤害`);
}
assert.equal(ns.api.transform("無効化",false,false,false,"original"),"無効化");
assert.equal(ns.state.catalog.ui.normalizedEntries.has("団長名:"),false);

const data = {};
class MasterData {
  static get Instance() { return data; }
  SetMasterData() {
    data.MasterCharacterList = {DataList:[]};
    data.MasterCharacterTextResourceList = {};
    data.MasterBattleSkillDataList = {};
    data.MasterItemList = {DataList:[]};
  }
  setLoginMasterData() {
    data.MasterSkinCharacterList = {DataList:[]};
    data.MasterPaymentList = {DataList:[]};
    data.MasterPaymentItemPackList = {DataList:[]};
    data.MasterPaymentBonusList = {DataList:[]};
  }
}
class Layouter {
  constructor() { this._layoutName = "header"; }
  getText() { return this.field ??= {}; }
  getAutoCenteringText(key) { return this.getText(key); }
}
class SceneDialogMessage {
  onLayouterComplete() {
    if (this.isListView) return;
    const original = this._layouter.getText("message");
    const converted = StringUtil.convertHtml(this.message, original.style);
    let field = original;
    if (converted.hasHtmlTag) {
      field = new MultiStyleText(converted.text, converted.styles);
      field.name = original.name;
      field.x = original.x;
      field.y = original.y;
      this._layouter.addChildAt(field, this._layouter.getChildIndex(original));
      original.destroy();
    } else {
      field.text = converted.text;
    }
    return field;
  }
}
function textStyle(fontFamily = "migmix1M") {
  return {fontFamily,fontWeight:"normal",fontSize:20,clone() { return {...this}; }};
}
class PixiText {
  constructor(text="",style=textStyle()) { this._text=text; this._style=style; }
  get style() { return this._style; }
  set style(style) { this._style=style; this.dirty=true; }
  get text() { return this._text; }
  set text(value) { this._text=value; this.dirty=true; }
  updateText() { this.drawnStyle=this._style; return this._text; }
}
class MultiStyleText extends PixiText {
  constructor(text,styles) {
    super(text);
    this.styles=styles;
    this.texture={orig:{width:1,height:1}};
    this.scale={x:1,y:1,set(value) { this.x=this.y=value; }};
  }
  set styles(styles) { this.textStyles=styles; this._style={...textStyle(styles.default.fontFamily),...styles.default}; this.dirty=true; }
  get width() { return this.texture.orig.width*this.scale.x; }
  get height() { return this.texture.orig.height*this.scale.y; }
  getFontString(style) { return style.fontFamily; }
  updateText() {
    this.drawnFont=this.getFontString(this.textStyles.default);
    this.drawnTagFont=this.getFontString(this.textStyles.style_0 ?? this.textStyles.default);
    const size = context.PIXI.TextMetrics?.measureText(ns.api.stripTags(this._text),this._style);
    if (size) this.texture.orig={width:size.maxLineWidth,height:size.height};
    return this._text;
  }
}

const red = "<font color='#ff0000'>";
const layoutPrefix = '<TEXTFORMAT LEFTMARGIN="5" RIGHTMARGIN="5" LEADING="-2" EMBEDFONTS="0"><P ALIGN="CENTER">';
const plainFont = '<FONT SIZE="20" LETTERSPACING="0" KERNING="0" EMBEDFONTS="0">';
const raidRed = "<font color='#FF0000'>";
const templateFixture = {
  DESIGNATED_NUM_TURNING_CARD_TEXT: "{0}を{1}消費して\n{2}枚のカードをめくりますか？\n{3}所持数 {4} → {5}",
  ENCOUNT_RAID_BOSS: (level, name, hp, maxHp, duration) =>
    `Lv ${level} ${name}\nHP ${hp} / ${maxHp}\nレイドボス逃亡まで あと ${duration}\nレイドボスの討伐にいますぐ向かいますか？`,
  RAID_WITHDRAWAL_MESSAGE: "現在出現中の\nLv{0} {1}\nから撤退しますか？",
  RAID_WITHDRAWAL_SUCCESS_MESSAGE: "Lv{0} {1}から\n撤退を行いました",
  EVENT_PAGE_CONFIRM_SUMMON_RAID_MESSAGE: (item, cost, owned, boss) =>
    '<FONT SIZE="20"></FONT>' + layoutPrefix + plainFont + item + "を " + raidRed + cost + "</font> 消費して\n"
    + boss + "を召喚しますか？\n" + item + "　所持数 " + owned + " -> " + raidRed + (owned - cost) + "</font></FONT></P></TEXTFORMAT>",
  WHALE_SKILL_ELEMENT_DESCRIPTION: "{0}属性のキャラから1人の攻撃力を変換し、敵単体に\nダメージを与える\n{1}属性の人数を多く編成するほど、発動率が上昇",
  WHALE_CRUISER_DEVELOP_DIALOG: "{0}を開発しますか？\n{1}所持数　{2}　→　{3}",
  WHALE_CRUISER_DEVELOP_COMPLETE_DIALOG: "{0}の開発が完了しました",
  EVENT_PAGE_CONFIRM_SWAN_BOAT_RACE_BET_MESSAGE: '<FONT SIZE="20">　<br /></FONT>' + layoutPrefix + plainFont
    + "{0}<br>「{1}」に {2} BETしますか？<br><br><br>{3}所持数 {4} -> {5}</P></TEXTFORMAT>",
  SHOP_POSSESSIONS_DIALOG: '<FONT SIZE="20">　<br /></FONT>' + layoutPrefix + '<FONT SIZE="20">'
    + "{0}を{1}消費して{2}を {3} 増加しますか？<br><br>{4} {5} -> {6}<br>{7}所持数 {8} -> {9}</P></TEXTFORMAT>",
  STORAGE_CHARA_STRENGTH_DIALOG_NUMBERCHANGE: '<FONT SIZE="20"></FONT>' + layoutPrefix + plainFont
    + "{0}を" + red + " {1} </font>個 合成に使用しますか？<br><br><br><br><br><br> {2} 所持数 　{3} -> " + red + "{4}</font></P></TEXTFORMAT>",
  STORAGE_CHARA_MATERIAL_DIALOG_SELL_NUMBERCHANGE_HTML5: '<FONT SIZE="20"></FONT>' + layoutPrefix + plainFont
    + "{0}を" + red + " {1} </font>個 売却しますか？<br><br><br><br><br> {2} 所持数 　{3} -> " + red + "{4}</font></P></TEXTFORMAT>",
  EQUIPMENT_REFINE_EXCHANGE_WARNING_MATERIAL: red + "※+8以上の装備が含まれています</font>",
  EQUIPMENT_REFINE_EXCHANGE_DIALOG_MESSAGE: layoutPrefix + plainFont.replace('SIZE="20"', 'SIZE="16"')
    + "{0}を {1} 使用して、{2}を {3} 精製しますか？<br>{4}に精製した装備はうしなわれます<br>{5}"
    + '<br><font size="14">※1度に大量の精製を行うと、完了まで時間がかかる場合があります    </font>'
    + "<br><br><br><br><br>{6}所持数 {7} -> {8}</P></TEXTFORMAT>",
  GARDEN_SHOP_LAYER_INFORMATION: "購入する{0}を選択してください",
  GARDEN_SHOP_CONFIRM_MESSAGE: "{0}を購入しますか？",
  GARDEN_SHOP_COMPLETE_MESSAGE: "{0}の購入が完了しました",
  GARDEN_SHOP_CONFIRM_REQUIRE_MESSAGE: "\n{0}所持数 {1} -> {2}",
  GARDEN_SHOP_REQUIRE_POINT: "必要{0}数:{1}",
  GARDEN_SHOP_POSSESSION_POINT: "所持{0}数:{1}",
  GARDEN_SHOP_SEED_SHORTAGE_ERROR: "{0}が足りません",
  GARDEN_SHOP_NAZUNA_SHORTAGE_ERROR: "{0}が足りません\nショップで購入しますか？",
  GARDEN_SHOP_CONFIRM_REQUIRE_SUGOUDE: "{0}(有償)所持数 {1} -> {2}\n{3}(無償)所持数 {4} -> {5}",
  BOX_GACHA_NOTICE_MESSAGE_75: name => "<FONT>※イベントガチャのラインナップは、通常BOXが10種、<br />　無限にリセット可能なEX BOXが1種となります。<br />"
    + "※イベントガチャは次のラインナップに進むとプレイに<br />　必要な『" + name + "』が多くなります。<br /></FONT>",
  GIGANTIC_PEST_LOG_JOIN_LINE_1: name => '<FONT SIZE="12">' + name + "が</FONT>",
  GIGANTIC_PEST_LOG_NUM_LINE_1: name => '<FONT SIZE="12">' + name + "が</FONT>",
  STAGE_LOG_ADD_GOLD: amount => "ゴールドを<font color='#FFFF00'>" + amount + "</font>獲得",
  GIFT_LIMIT_OVER_CONFIRMATION_DIALOG: "{0}を使用して、好感度・咲を解放しますか？\n{1}　所持数　{2}->　{3}",
  GIFT_LIMIT_OVER_TIKAI_CONFIRMATION_DIALOG: "{0}を使用して、好感度・誓を解放しますか？\n{1}　所持数　{2}->　{3}",
  GIFT_MARRIAGE_CONFIRMATION_DIALOG: "{0}を使用して、永遠の誓いを行いますか？\n{1}　所持数　{2}->　{3}",
  GIFT_MARRIAGE_BLESSING_CONFIRMATION_DIALOG: "{0}を使用して、永遠の誓い(祝福)を行いますか？\n{1}　所持数　{2}->　{3}",
  GIFT_LIMIT_OVER_DIALOG_MESSAGE: "{0}が解放されました",
  GIFT_MAX_BONUS_GET_MESSAGE: "ご褒美で華霊石を{0}個獲得！\n同一キャラ1人につき1回まで獲得できます",
};

const StringUtil = {
  convertHtml(text,style) {
    const styles={default:style};
    const tags=[];
    let index=0;
    const converted=text.replace(/<\/?[A-Z][^>]*>/giu,tag => {
      if (/^<br\s*\/?>$/iu.test(tag)) return "\n";
      if (/^<\/font/iu.test(tag)) {
        const name=tags.pop();
        return name ? "</"+name+">" : "";
      }
      if (!/^<font/iu.test(tag)) return "";
      const color=/color\s*=\s*['"]([^'"]+)['"]/iu.exec(tag)?.[1];
      const name=color && "style_"+index++;
      tags.push(name);
      if (!name) return "";
      styles[name]={...style,fill:color};
      return "<"+name+">";
    });
    // The real converter wraps the text preceding the first color tag in <default>.
    const indent = /^ {3}(?=<font\b)/u.exec(text)?.[0];
    return {text:indent ? "<default>"+indent+"</default>"+converted.slice(indent.length) : converted,styles,hasHtmlTag:index>0};
  },
  makeHTMLTextColor(text,pattern) {
    return "<FONT COLOR='#FFFFFF'>"+text.replace(pattern,match=>"<FONT COLOR='#00FF00'>"+match+"</FONT>")+"</FONT>";
  },
  substitute(text,...args) { return text.replace(/\{(\d+)\}/gu,(_,index)=>args[index]); },
};
const PixiTextUtil = {
  calcWordWrap(value) { return value; },
  getMysetSortButtonText() { return {text:"迎撃",style:{fontSize:18}}; },
  textCentering() {},
};
context.PIXI = {Text:PixiText};
context.MultiStyleText = MultiStyleText;
class SceneDialogGiftRewardVoice {
  initialize() {}
}
context.root = {
  system:{NativeSound:{instance:{}}},
  masterdata:{MasterData},
  scenes:{SceneDialogMessage,SceneDialogGiftRewardVoice},
  scenedata:{SceneWorkRoom:{ItemListElement:class {}},SceneExchange:{ExchangeListElement:class {}}},
  ui:{layout:{Layouter,BasicListParameter:{}}},
  util:{StringUtil,PixiTextUtil},
  consts:{layouts:{header:"header",garden_insect_detail:"garden_insect_detail",garden_insect_popup:"garden_insect_popup",mini_game_kedama_game_select_character:"mini_game_kedama_game_select_character"},components:{header:{textPlayerName:"playerName"},garden_insect_detail:{type:"type"}}},
  TEXT:Object.assign(templateFixture,{SUPPORT_BY_HELP_USER:"{0}の援護部隊",FRIEND_REQUEST_ERROR_REQUESTED: name=>"既に"+name+"さんへ戦友申請済みです！"}),
};
context.root.TEXT.SUGOROKU_REWARD_ITEM_LIST_POPUP_TEXT = (first, second) =>
  "<font>" + first + "</font><font>" + second + "</font><br>プレゼントボックスをご確認ください";
const originalWrap = PixiTextUtil.calcWordWrap;
const originalPreset = PixiTextUtil.getMysetSortButtonText;
const { root: startup } = context;
startup.system.NativeSound.instance = null;
startup.resourcemanager = { ResourceURL: { hash: url => url } };
Object.defineProperty(startup.resourcemanager, "VoiceManager", { get() { throw Error("lazy initializer read"); } });
periodic();
assert.equal(ns.state.gameReady, true);
assert.equal(stopped, false);
class StartupVoiceManager { playHowl() {} }
startup.resourcemanager.VocieManagerForHowlerJs = StartupVoiceManager;
Object.assign(startup.scenes, { SceneMyPage: class {}, SceneWorkRoomBookVoice: class {} });
startup.scenedata.SceneMyPage = { MyPageCharacterUseBustup: class {}, MyPageNazuna: class {} };
context.PIXI.Graphics = class {};
const previousStartupMetrics = context.PIXI.TextMetrics;
context.PIXI.TextMetrics = { measureText() {} };
const originalVoicePlay = StartupVoiceManager.prototype.playHowl;
const installGachaScope = ns.api.installGachaScope;
ns.api.installGachaScope = () => { throw Error("simulated earlier general hook failure"); };
periodic();
assert.notEqual(StartupVoiceManager.prototype.playHowl, originalVoicePlay);
assert.equal(ns.state.voiceInstallStatus, "manager-hooked");
assert.equal(stopped, false);
ns.api.installGachaScope = installGachaScope;
periodic();
assert(stopped);

const defaultConfig = read("config.js");
assert.equal(ns.config.voiceSubtitles, true);
vm.runInContext(defaultConfig.replace("voiceSubtitles: true", "voiceSubtitles: false"), context, { filename: "config.js" });
assert.equal(ns.config.voiceSubtitles, false);
class DisabledVoiceManager { playHowl() {} }
startup.resourcemanager.VocieManagerForHowlerJs = DisabledVoiceManager;
const disabledVoicePlay = DisabledVoiceManager.prototype.playHowl;
stopped = false;
ns.api.start();
assert.equal(DisabledVoiceManager.prototype.playHowl, disabledVoicePlay);
assert.equal(ns.state.voiceInstallStatus, "disabled");
assert.equal(ns.state.gameReady, true);
assert(stopped);
vm.runInContext(defaultConfig, context, { filename: "config.js" });
startup.resourcemanager.VocieManagerForHowlerJs = StartupVoiceManager;
message("font-ready",{status:"loaded"});
context.PIXI.TextMetrics = previousStartupMetrics;
const source = "本作品はフィクションです。\n実在の人物、団体、事件などに一切関係ありません。";
const plain = new PixiText();
const converted = StringUtil.convertHtml(source,plain._style);
plain.text = converted.text;
assert.equal(plain.updateText(false),"本作为虚构作品。\n与现实中的人物、团体和事件无关。");
assert.equal(plain.drawnStyle.fontFamily,ns.api.chineseFont);
assert.equal(plain.drawnStyle.fontWeight,"700");
assert.equal(plain._style.fontFamily,"migmix1M");
const other = new PixiText(converted.text);
other.updateText(false);
assert.equal(other.drawnStyle.fontFamily,"migmix1M");
plain.text = "未収録の説明";
plain.updateText(false);
assert.equal(plain.drawnStyle.fontFamily,"migmix1M");

const decorated = StringUtil.convertHtml(richSource,textStyle());
const saleMessage = (name, count, owned) => '<FONT SIZE="20"></FONT>' +
  '<TEXTFORMAT LEFTMARGIN="5" RIGHTMARGIN="5" LEADING="-2" EMBEDFONTS="0"><P ALIGN="CENTER">' +
  '<FONT SIZE="20" LETTERSPACING="0" KERNING="0" EMBEDFONTS="0">' +
  `${name}を<font color='#ff0000'> ${count} </font>個 売却しますか？<br><br><br><br><br>` +
  ` ${name} 所持数 　${owned} -> <font color='#ff0000'>${owned - count}</font></P></TEXTFORMAT>`;
for (const [name, displayedName, count, owned] of [
  ["首飾りオキタエール(銀)", "项链强化灵（银）", 1, 346],
  ["未収録素材", "未収録素材", 99, 12000],
]) {
  const dialog = StringUtil.convertHtml(saleMessage(name, count, owned), textStyle());
  assert.equal(dialog.text, `确定出售${displayedName}<style_0> ${count} </style_0>个吗？\n\n\n\n\n ` +
    `${displayedName} 持有量　${owned} → <style_1>${owned - count}</style_1>`);
  assert.equal(dialog.styles.default.fontFamily, ns.api.chineseFont);
  assert.equal(dialog.styles.style_0.fill, "#ff0000");
  assert.equal(dialog.styles.style_1.fill, "#ff0000");
}
const ownStyles = {default:{fontFamily:"migmix1M"},style_0:{fontFamily:"migmix1M",fill:"gold"}};
const rich = new MultiStyleText(decorated.text,ownStyles);
await Promise.resolve();
assert.equal(rich.updateText(false),"<style_0>奖励</style_0>");
assert.equal(rich.drawnFont,ns.api.chineseFont);
assert.equal(rich.drawnTagFont,ns.api.chineseFont);
assert.equal(rich.textStyles.style_0.fill,"gold");
const unrelatedRich = new MultiStyleText(decorated.text,ownStyles);
unrelatedRich.updateText(false);
assert.equal(unrelatedRich.drawnFont,"migmix1M");
assert.notEqual(PixiTextUtil.calcWordWrap,originalWrap);
assert.notEqual(PixiTextUtil.getMysetSortButtonText,originalPreset);
const copy = PixiTextUtil.getMysetSortButtonText(0,"のコピー");
assert.equal(copy.text,"复制 迎撃");
assert.equal(ns.getMeta(copy).literal,true);
const layouter = new Layouter();
const protectedName = layouter.getText("playerName");
assert.equal(ns.getMeta(protectedName).literal,true);
const beforeInstall = SceneDialogMessage.prototype.onLayouterComplete;
ns.api.installShopConfirmations(context.root);
ns.api.installClaimText(context.root);
assert.equal(SceneDialogMessage.prototype.onLayouterComplete,beforeInstall);
function rewardDialog(message) {
  const field = Object.assign(new PixiText(), {name:"message",x:40,y:80});
  const button = {name:"okButton"};
  const prizeIcon = {name:"prizeIcon"};
  const children = [button,field,prizeIcon];
  field.destroy = () => children.splice(children.indexOf(field),1);
  const dialog = Object.assign(new SceneDialogMessage(), {
    message,
    _layouter:{
      getContainer:() => ({width:300,height:145}),
      getText:() => field,
      getChildIndex:(child) => children.indexOf(child),
      addChildAt:(child,index) => children.splice(index,0,child),
    },
  });
  return {dialog,field,children,button,prizeIcon};
}
function rouletteMessage(reward) {
  return ["おめでとうございます",reward,"が当選いたしました","当選アイテムとGOGOルーレットプレイ報酬は",
    "プレゼントボックスからお受取りください"].join("\n");
}
data.MasterItemList = {DataList:[{strName:"華霊石",ItemCategoryID:3},{strName:"オモイデ種",ItemCategoryID:3},
  {strName:"コダイバナの技花（虹）",ItemCategoryID:3}]};
context.root.net = {constant:{Common:{ITEM_CATEGORY_ID_CHARACTER:1,ITEM_CATEGORY_ID_EQUIPMENT:2}}};
const rouletteCopy = reward => ["恭喜抽中！",reward,"中奖道具已发至礼物箱。","GOGO 轮盘参与奖励","也请到礼物箱领取。"].join("\n");
for (const [reward,localized] of [
  ["オモイデ種 × 1000","回忆种子 × 1000"],
  ["華霊石 × 1","华灵石 × 1"],
  ["コダイバナの技花（虹） × 1","古代花的技花（虹） × 1"],
  ["未収録の装備 × 1","未収録の装備 × 1"],
]) {
  const original = rouletteMessage(reward);
  const {dialog,field,children,button,prizeIcon} = rewardDialog(original);
  const label = dialog.onLayouterComplete();
  assert.equal(label,field);
  assert.deepEqual(children,[button,label,prizeIcon]);
  assert.equal(label.updateText(false),rouletteCopy(localized));
  assert.equal(label.drawnStyle.fontFamily,ns.api.chineseFont);
  assert.equal(dialog.message,original);
  assert.equal(ns.state.activeRichReward,undefined);
}
{
  const message = "『カケナガァシグモを捕獲』の達成\nおめでとうございます\n報酬はプレゼントボックスよりお受け取りください\n一部アイテムは直接追加されました";
  const { dialog } = rewardDialog(message);
  assert.equal(dialog.onLayouterComplete().updateText(false),
    "「捕获温泉卵蜘蛛」已完成\n恭喜！\n请到礼物箱领取奖励。\n部分道具已直接发放。");
  assert.equal(dialog.message, message);
}
const taggedReward = "『試験任務』\nのクリア報酬として\n華霊石を<font color='#ff0000'>1000</font>個獲得しました\nプレゼントボックスよりお受け取りください";
const taggedLabel = rewardDialog(taggedReward).dialog.onLayouterComplete();
assert(taggedLabel instanceof MultiStyleText);
assert.equal(taggedLabel.textStyles.default.fontFamily,ns.api.chineseFont);
assert.equal(taggedLabel.textStyles.style_0.fontFamily,ns.api.chineseFont);
assert.match(ns.api.stripTags(taggedLabel.text),/华灵石 × 1000/u);
const unchanged = rewardDialog("未翻訳の本文");
assert.equal(unchanged.dialog.onLayouterComplete(),unchanged.field);
assert.equal(unchanged.field.text,"未翻訳の本文");
const failingDialog = rewardDialog(taggedReward).dialog;
failingDialog._layouter.addChildAt = () => { throw new Error("renderer failed"); };
const previousReward = {source:"outer",output:"outer"};
ns.state.activeRichReward = previousReward;
assert.throws(() => failingDialog.onLayouterComplete(),/renderer failed/u);
assert.equal(ns.state.activeRichReward,previousReward);
ns.state.activeRichReward = undefined;
delete data.MasterItemList;
delete context.root.net;
const exactUserValue = "無効化";
assert.equal(StringUtil.substitute(context.root.TEXT.SUPPORT_BY_HELP_USER,exactUserValue),exactUserValue+"的支援部队");
assert.equal(context.root.TEXT.FRIEND_REQUEST_ERROR_REQUESTED(exactUserValue),"已经向"+exactUserValue+"发送过战友申请！");

const substitute = (id, ...args) => StringUtil.substitute(templateFixture[id], ...args);
assert.equal(substitute("DESIGNATED_NUM_TURNING_CARD_TEXT", "ゲームコイン", 100, 2, "ゲームコイン", "2,000", "1,900"),
  "消耗游戏币100个\n翻开2张卡片吗？\n游戏币持有量 2,000 → 1,900");
for (const [duration, localized] of [["02時間00分00秒", "02小时00分00秒"], ["00時間07分09秒", "00小时07分09秒"]]) {
  assert.equal(templateFixture.ENCOUNT_RAID_BOSS(90, "シハツクリサリス", "2,237,236", "2,237,236", duration),
    `Lv 90 始发之蛹\nHP 2,237,236 / 2,237,236\n距离突袭首领逃走还剩 ${localized}\n现在前往讨伐突袭首领吗？`);
}
assert.match(templateFixture.ENCOUNT_RAID_BOSS(90, "未収録ボス", "2,237,236", "2,237,236", "00時間07分09秒"),
  /^Lv 90 未収録ボス\nHP 2,237,236 \/ 2,237,236\n/u);
assert.equal(substitute("RAID_WITHDRAWAL_MESSAGE", "90", "ナイド・フラグメ"),
  "要从当前出现的\nLv90 奈德·碎片\n撤退吗？");
assert.equal(substitute("RAID_WITHDRAWAL_SUCCESS_MESSAGE", "90", "タネホシードー・デスティニー"),
  "已从Lv90 贪种蝇·命运\n撤退");
assert.equal(substitute("RAID_WITHDRAWAL_SUCCESS_MESSAGE", "90", "未収録ボス"),
  "已从Lv90 未収録ボス\n撤退");
assert.equal(ns.api.translatePresentSource("「トライサンボン」発見者報酬"), "「三叉角虫」发现者奖励");
assert.equal(ns.api.translatePresentSource("「未収録ボス」討伐戦参加報酬"), "「未収録ボス」讨伐战参与奖励");
assert.equal(ns.api.translateRaidBossName("ゼツコー・チョウ"), catalog.ui.scopedEntries.insectBookName["ゼツコー･チョウ"]);
{
  class RaidLayouter {
    constructor(layout) { this._layoutName = layout; this.fields = new Map(); }
    getText(key) {
      if (!this.fields.has(key)) this.fields.set(key, new PixiText());
      return this.fields.get(key);
    }
    getAutoCenteringText(key) { return this.getText(key); }
  }
  const layouts = ["raid_boss_list_item", "raid_boss_list_history_item", "raid_boss_confirmation",
    "event_raidboss_layer", "event_raid_second"];
  ns.api.installLayouter({ ui:{ layout:{ Layouter:RaidLayouter } },
    consts:{ layouts:Object.fromEntries(layouts.map(layout => [layout, layout])), components:{} } });
  for (const layout of layouts) {
    const layouter = new RaidLayouter(layout);
    const boss = ns.getMeta(layouter.getAutoCenteringText("BossNameText"));
    assert.equal(boss.scope.translate("トライサンボン"), "三叉角虫");
    assert.equal(boss.scope.translate("未収録ボス"), "未収録ボス");
    assert.equal(boss.scope.translate("タネホシードー・フリーダム"), "贪种蝇·自由");
    if (layout.includes("list")) assert.ok(ns.getMeta(layouter.getText("FinderNameText")).literal);
  }
}
const flowerGem = "華霊石";
assert.match(substitute("WHALE_SKILL_ELEMENT_DESCRIPTION", "斬", "斬"), /1 名 斩 属性角色/u);
assert.equal(substitute("WHALE_CRUISER_DEVELOP_DIALOG", "マンタ艇", "ゴールド", "196239172", "195989172"),
  "要开发蝠鲼艇吗？\n金币持有量　196239172 → 195989172");
assert.equal(substitute("WHALE_CRUISER_DEVELOP_DIALOG", "マンタ艇【防御型】", "未収録素材", "12", "5"),
  "要开发蝠鲼艇【防御型】吗？\n未収録素材持有量　12 → 5");
assert.equal(substitute("WHALE_CRUISER_DEVELOP_COMPLETE_DIALOG", "マンタ艇【防御型】"), "蝠鲼艇【防御型】开发完成");
assert.equal(ns.api.translateWhaleText("クジラ艇の防御力が10%、防御時のダメージ軽減率が1%上昇　"),
  "鲸鱼艇防御力提升10%，防御时减伤率提高1%。");
assert.equal(ns.api.translateWhaleText("※他アビリティとの組み合わせで軽減率は最大+20%まで上昇"),
  "※与其他能力叠加时，减伤率增幅上限为+20%。");
const stored = substitute("STORAGE_CHARA_STRENGTH_DIALOG_NUMBERCHANGE", flowerGem, 1, flowerGem, 10, 9);
assert.match(stored, /要使用华灵石/u);
assert.equal((stored.match(/<br>/gu) ?? []).length, 6);
const protectedItem = "スゴウデ庭師への依頼状";
ns.api.otherEntityText.add(protectedItem);
assert.match(substitute("STORAGE_CHARA_STRENGTH_DIALOG_NUMBERCHANGE", protectedItem, 1, protectedItem, 10, 9), /要使用スゴウデ庭師への依頼状</u);
ns.api.otherEntityText.delete(protectedItem);
ns.api.otherEntityText.add(flowerGem);
assert.match(StringUtil.substitute(" " + templateFixture.SHOP_POSSESSIONS_DIALOG,
  flowerGem, red + "3</font>", "装備所持枠", 5, "装備所持枠", 200, 205, flowerGem, 19, 16), /要消耗华灵石/u);
ns.api.otherEntityText.delete(flowerGem);
ns.api.untranslatedSkinText.add(ns.api.skinTextKey(flowerGem));
assert.match(substitute("STORAGE_CHARA_STRENGTH_DIALOG_NUMBERCHANGE", flowerGem, 1, flowerGem, 10, 9), /要使用華霊石</u);
ns.api.untranslatedSkinText.delete(ns.api.skinTextKey(flowerGem));
assert.deepEqual(
  [...ns.api.splitRichMessageRows("<default> 　\n要消耗华灵石 </default><style_0>100</style_0><default> 个</default>")],
  ["<default>要消耗华灵石 </default><style_0>100</style_0><default> 个</default>"]
);
const horse = "華霊石$&{2}";
const wanted = red + "3</font>";
const bet = substitute("EVENT_PAGE_CONFIRM_SWAN_BOAT_RACE_BET_MESSAGE", "", horse, wanted, red + flowerGem + "</font>", 12, 9);
assert.match(bet, /「華霊石\$&\{2\}」/u);
assert(bet.includes(wanted));
assert(bet.includes(red + "华灵石</font>"));
assert.equal(ns.api.isTemplateOutput(bet), true);
assert.equal(StringUtil.convertHtml(bet, textStyle()).styles.default.fontFamily, ns.api.chineseFont);
const capacity = StringUtil.substitute(" " + templateFixture.SHOP_POSSESSIONS_DIALOG,
  flowerGem, wanted, "装備所持枠", 5, "装備所持枠", 200, 205, flowerGem, 19, 16);
assert.match(capacity, /^ <FONT.*要消耗华灵石.*扩充装备容量 5 格/u);
assert.match(capacity, /装备容量 200 → 205<br>华灵石持有量 19 → 16/u);

// Favorability dialogs: gift item args, concatenated date-scene notice, love-meter reward, and voice reward list.
const giftItems = ["咲花のハート", "誓いのハート", "誓いの指輪", "誓いの指輪(祝福)"];
for (const item of giftItems) ns.api.otherEntityText.add(item);
try {
  const sakuConfirm = substitute("GIFT_LIMIT_OVER_CONFIRMATION_DIALOG", "咲花のハート", "咲花のハート", "81", "80");
  assert.equal(sakuConfirm, "要使用咲花之心解锁好感度·咲吗？\n咲花之心　持有量　81 → 80");
  const sakuConverted = StringUtil.convertHtml(sakuConfirm, textStyle());
  const sakuField = new PixiText(sakuConverted.text, textStyle());
  assert.equal(sakuField.updateText(false), sakuConfirm);
  assert.equal(sakuField.drawnStyle.fontFamily, ns.api.chineseFont);
  assert.equal(substitute("GIFT_LIMIT_OVER_TIKAI_CONFIRMATION_DIALOG", "誓いのハート", "誓いのハート", "12", "11"),
    "要使用誓约之心解锁好感度·誓吗？\n誓约之心　持有量　12 → 11");
  assert.equal(substitute("GIFT_MARRIAGE_CONFIRMATION_DIALOG", "誓いの指輪", "誓いの指輪", "3", "2"),
    "要使用誓约戒指缔结永恒誓约吗？\n誓约戒指　持有量　3 → 2");
  assert.equal(substitute("GIFT_MARRIAGE_BLESSING_CONFIRMATION_DIALOG", "誓いの指輪(祝福)", "誓いの指輪(祝福)", "2", "1"),
    "要使用誓约戒指（祝福）缔结永恒誓约（祝福）吗？\n誓约戒指（祝福）　持有量　2 → 1");
  assert.equal(substitute("GIFT_LIMIT_OVER_DIALOG_MESSAGE", "好感度・咲"), "已解锁好感度·咲");
  assert.equal(substitute("GIFT_LIMIT_OVER_DIALOG_MESSAGE", "好感度・誓"), "已解锁好感度·誓");
} finally {
  for (const item of giftItems) ns.api.otherEntityText.delete(item);
}
const maxBonusWithDate = substitute("GIFT_MAX_BONUS_GET_MESSAGE", "100") +
  "\n\nさらにキャラクターのデートシーン(1回目)も解放されました。\n執務室の図鑑から確認できます。";
const maxBonusStyle = textStyle();
const maxBonusConverted = StringUtil.convertHtml(maxBonusWithDate, maxBonusStyle);
assert.equal(maxBonusConverted.text,
  "获得100个华灵石作为奖励！\n每1名角色最多可获得1次。\n\n同时解锁了角色的第1段约会剧情。\n可在执务室的图鉴中查看。");
const maxBonusField = new PixiText(maxBonusConverted.text, maxBonusStyle);
assert.equal(maxBonusField.updateText(false), maxBonusConverted.text);
assert.equal(maxBonusField.drawnStyle.fontFamily, ns.api.chineseFont);
const loveMeterReward = StringUtil.convertHtml(
  "おめでとうございます！\nラブメーターランクが10になったことで\n特別な専用装備がプレゼントBOXに贈られました。\n\n<font color='#FF0000'>※再度、報酬を受け取ることはできません</font>",
  textStyle(),
);
assert.equal(ns.api.stripTags(loveMeterReward.text),
  "恭喜！\n爱之计量条等级达到10，\n已将特别专用装备发至礼物箱。\n\n※无法再次领取此奖励");
assert.equal(loveMeterReward.styles.default.fontFamily, ns.api.chineseFont);
assert.equal(loveMeterReward.styles.style_0.fontFamily, ns.api.chineseFont);
const voiceRewardRows = [new PixiText("・自己紹介"), new PixiText("・戦闘開始①")];
const voiceRewardDialog = Object.assign(new SceneDialogGiftRewardVoice(), {
  _layouter: { getContainer: () => ({ width: 700 }) },
  _scrollView: { getContentLayer: () => ({ children: voiceRewardRows }) },
});
voiceRewardDialog.initialize();
assert.equal(voiceRewardRows[0].updateText(false), "・自我介绍");
assert.equal(voiceRewardRows[0].drawnStyle.fontFamily, ns.api.chineseFont);
assert.equal(voiceRewardRows[1].updateText(false), "・战斗开始①");
assert.equal(voiceRewardRows[1].drawnStyle.fontFamily, ns.api.chineseFont);

const gardener = "スゴウデ庭師への依頼状";
for (const [category, localized] of [
  ["背景", "背景"], ["東屋", "凉亭"], ["庭木", "庭园树木"], ["オブジェ", "摆件"],
  ["BGM", "BGM"], ["植木", "盆栽"], ["庭園キャラ", "庭园角色"], ["ミニゲーム", "小游戏"], ["テーマセット", "主题套装"],
]) {
  assert.equal(substitute("GARDEN_SHOP_LAYER_INFORMATION", category), `请选择要购买的${localized}`);
  assert.equal(ns.api.transform(`購入する${category}を選択してください`), `请选择要购买的${localized}`);
}
assert.equal(substitute("GARDEN_SHOP_SEED_SHORTAGE_ERROR", "庭園メダル"), "庭园勋章不足");
assert.equal(substitute("GARDEN_SHOP_SEED_SHORTAGE_ERROR", "ゴールド"), "金币不足");
assert.equal(substitute("GARDEN_SHOP_NAZUNA_SHORTAGE_ERROR", gardener), "巧匠园丁委托书不足。\n要前往商店购买吗？");
assert.equal(substitute("GARDEN_SHOP_CONFIRM_REQUIRE_MESSAGE", "庭園メダル", 100, 40), "\n庭园勋章 持有量 100 → 40");
for (const key of ["スノーガーデンツリー", "ノーマル鉢植え"]) ns.api.otherEntityText.add(key);
assert.equal(substitute("GARDEN_SHOP_CONFIRM_MESSAGE", "スノーガーデンツリー"), "要购买雪园树吗？");
assert.equal(substitute("GARDEN_SHOP_COMPLETE_MESSAGE", "ノーマル鉢植え"), "已购买" + catalog.ui.gardenItemEntries["ノーマル鉢植え"]);
assert.equal(substitute("GARDEN_SHOP_CONFIRM_MESSAGE", "未収録の庭園家具"), "要购买未収録の庭園家具吗？");
for (const key of ["スノーガーデンツリー", "ノーマル鉢植え"]) ns.api.otherEntityText.delete(key);
assert.equal(substitute("GARDEN_SHOP_REQUIRE_POINT", gardener, 2), "所需巧匠园丁委托书：2");
assert.equal(substitute("GARDEN_SHOP_POSSESSION_POINT", gardener, 5), "巧匠园丁委托书持有量：5");
const confirmation = "<font color='#000000'>" + substitute("GARDEN_SHOP_CONFIRM_MESSAGE", gardener)
  + "\n" + substitute("GARDEN_SHOP_REQUIRE_POINT", gardener, 2) + "\n" + gardener + "所持数 5 -> 3</font>\n"
  + red + substitute("GARDEN_SHOP_CONFIRM_REQUIRE_SUGOUDE", gardener, 1, 1, gardener, 4, 2) + "</font>";
const localConfirmation = ns.api.translateGardenConfirmation(confirmation);
assert.match(localConfirmation, /购买.*巧匠园丁委托书.*\n所需巧匠园丁委托书：2\n巧匠园丁委托书 持有量 5 → 3/u);
assert.match(localConfirmation, /付费巧匠园丁委托书 持有量 1 → 1\n免费巧匠园丁委托书 持有量 4 → 2/u);
assert.equal(ns.api.translateGardenConfirmation("<font color='#000000'>道具不足\n所需道具：2</font>"), undefined);

assert.equal(ns.api.transform("スプリングガーデン各地", false, false, true), "春庭各地");
assert.equal(ns.api.transform("ウインターローズ", false, false, true), "冬之蔷薇");
assert.equal(ns.api.transform("ハイスコア ―"), "最高分 ―");
assert.equal(ns.api.transform("ハイスコア 12345"), "最高分 12345");
assert.equal(ns.api.transform("03時間59分43秒"), "03小时59分43秒");
assert.equal(ns.api.transform("00時間07分09秒"), "00小时07分09秒");
assert.equal(ns.api.transform("2時間30分"), "2小时30分");
assert.equal(ns.api.transform("3時間くらい"), "3時間くらい");
{
  function SceneDialogHarvest() { this._insectIconList = []; }
  SceneDialogHarvest.ITEM_ICON_SIZE = 94;
  SceneDialogHarvest.prototype.setName = function (container, name) {
    const field = new context.PIXI.Text(name, textStyle());
    field.scale = { x: 1, y: 1, set(x, y) { this.x = x; this.y = y; } };
    container.children.push(field);
  };
  ns.api.installConfirmationTextBounds({ scenes: { SceneDialogHarvest } });
  const harvest = new SceneDialogHarvest();
  const icon = { children: [] };
  harvest._insectIconList.push(icon);
  harvest.setName(icon, "アクアラクラン");
  assert.equal(icon.children[0].updateText(false), "水底蝎");
  assert.equal(icon.children[0].drawnStyle.fontFamily, ns.api.chineseFont);
}
const insect = new Layouter();
insect._layoutName = "garden_insect_detail";
const species = insect.getText("type");
assert.equal(ns.getMeta(species).scope.translate("ガ"), "蛾");
assert.equal(ns.getMeta(species).scope.translate("カ"), "蚊");
assert.equal(ns.api.transform("ガ"), "ガ");
assert.equal(ns.api.transform("カ"), "カ");
for (const [field, source, expected] of [
  ["name", "ヨワ虫", catalog.ui.scopedEntries.insectBookName["ヨワ虫"]],
  ["area", "ブロッサムヒル", "茂盛之丘"],
  ["informationText", "スプリングガーデンでもっとも弱い害虫。\nよく新米花騎士の訓練相手にされている。",
    catalog.ui.scopedEntries.insectBookDescription["スプリングガーデンでもっとも弱い害虫。\nよく新米花騎士の訓練相手にされている。"]],
]) {
  assert.ok(expected && expected !== source);
  assert.equal(ns.getMeta(insect.getText(field)).scope.translate(source), expected);
}
assert.equal(ns.getMeta(Object.assign(new Layouter(), { _layoutName: "garden_insect_detail" }).getText("ruby")).scope, undefined);
const insectPopup = Object.assign(new Layouter(), { _layoutName: "garden_insect_popup" });
for (const key of ["NameText", "DummyText"]) {
  assert.equal(ns.getMeta(insectPopup.getText(key)).scope.translate("ヨワ虫"), catalog.ui.scopedEntries.insectBookName["ヨワ虫"]);
  assert.equal(ns.getMeta(insectPopup.getText(key)).scope.minFontSize, 8);
}
const kedama = Object.assign(new Layouter(), { _layoutName: "mini_game_kedama_game_select_character" });
assert.equal(ns.getMeta(kedama.getText("characterNameText")).scope.translate("ブロス"), "布洛丝");
assert.equal(ns.api.transform("ブロス"), "布洛丝");
assert.equal(ns.api.transform("ウィン(雪原のフォーマルワンピース)"), "Win(雪原礼服裙)");
assert.equal(ns.api.translateCharacterSkinName("アマル", "別バージョン"), "另一版本");
assert.equal(ns.api.translateCharacterSkinName("ベル", "ハロウィン　セクシー"), "万圣节　性感");
assert.equal(ns.api.translateCharacterSkinName("アルカ", "毛玉形態"), undefined);
assert.equal(ns.api.transform("(あと10ターン)"), "（剩余 10 回合）");
assert.equal(ns.api.transform("4 マス進めます"), "可前进 4 格");
assert.equal(ns.api.transform("エリア 11"), "区域 11");
assert.equal(ns.api.transform("お正月大入りシート2"), "新春豪华奖励卡 2");
assert.equal(ns.api.transform("獲得した累計「未収録投票券7」:"), "累计获得「未収録投票券7」：");
assert.equal(ns.api.transform("※獲得したトークン3は所持数に追加されます\n※トークン3の払い戻し数には、\n供託されたトークン3の未使用分も含まれます"),
  "※获得的「トークン3」将计入持有量。\n※返还的「トークン3」包含预存的「トークン3」中尚未使用的部分。");
assert.equal(ns.api.transform("ゲームコインの1戦あたりの賭け数を選択してください"),
  "请选择「游戏币」每1局的押注数量");
assert.equal(ns.api.transform("トークン3の1戦あたりの賭け数を選択してください"),
  "请选择「トークン3」每1局的押注数量");
assert.equal(ns.api.transform("※挑戦するには、1戦あたりの賭け数に対して、\n　最大勝負回数(51戦)の供託(預け金)が必要になります。\n　例）賭け数100を選択した場合、×51戦で「5,100個」のゲームコインが必要\n※1度でも負けた場合、賭けたゲームコインは全て消失しますが、\n　預けたゲームコインのうち、使用していない分は終了時に返却されます"),
  "※挑战时，需按每1局的押注数量，\n　预存最大对战次数(51局)的保证金(预存金)。\n　例）选择押注数100时，×51局需「5,100个」游戏币\n※只要落败1次，已押注的游戏币都将全部失去，\n　但预存的游戏币中未使用的部分将在结束时返还");
assert.equal(ns.api.transform("※挑戦するには、1戦あたりの賭け数に対して、\n　最大勝負回数(51戦)の供託(預け金)が必要になります。\n　例）賭け数100を選択した場合、×51戦で「5,100個」のトークン3が必要\n※1度でも負けた場合、賭けたトークン3は全て消失しますが、\n　預けたトークン3のうち、使用していない分は終了時に返却されます"),
  "※挑战时，需按每1局的押注数量，\n　预存最大对战次数(51局)的保证金(预存金)。\n　例）选择押注数100时，×51局需「5,100个」トークン3\n※只要落败1次，已押注的トークン3都将全部失去，\n　但预存的トークン3中未使用的部分将在结束时返还");
assert.equal(ns.api.transform("WINボーナス！"), "获胜奖励！");
assert.equal(context.root.TEXT.SUGOROKU_REWARD_ITEM_LIST_POPUP_TEXT(
  "華霊石を 15 獲得しました<br/>未知の道具を 1,200 獲得しました<br/>", "未知の形式<br/>"),
  "<font>获得「华灵石」 × 15<br/>获得「未知の道具」 × 1,200<br/></font><font>未知の形式<br/></font><br>请前往礼物箱查看。");


for (const [original, expected] of [
  ["<font color='0xFF0000'>原因：選択できる素材が1つもありません</font>", "连 1 个可选素材都没有"],
  [red + "※+8以上の装備が含まれています</font>", "强化至 +8 或更高的装备"],
  ["スタミナ　13　->　" + red + "5</font>", "体力　13　→　"],
  ["探索回数　1　->　" + red + "5</font>", "探索次数　1　→　"],
  ["スキップチケット　3　->　" + red + "1</font>", "扫荡券　3　→　"],
  ["賭けた華霊石の数：" + red + "2</font>個\n華霊石の払い戻し数：" + red + "5</font>個", "「华灵石」返还量："],
  ["華霊石所持数4 -> " + red + "2</font>", "华灵石 持有量 4 → "],
  ["華霊石必要供託数 " + red + "2</font>", "华灵石 所需押注量 "],
  ["次戦に進むには、再度華霊石を" + red + "2</font>個賭ける必要があります。\n\n"
    + "また、次戦の華霊石の賭け数に対する勝利時の払い戻し\n倍率は" + red + "2.5倍</font>になります。\n\n"
    + "なお、次戦に敗北した場合はこれまでの\n勝ち分の華霊石をすべて失います。", "若下一局获胜，返还的「华灵石」为"],
]) {
  const translated = ns.api.translateRichSource(original);
  assert(translated.includes(expected), translated);
  assert(ns.api.sameTags(translated, original));
  assert.equal(ns.api.numbers(translated), ns.api.numbers(original));
}
const raidTicket = "大物害虫の手配書";
const summonRaid = (item, cost, owned) => templateFixture.EVENT_PAGE_CONFIRM_SUMMON_RAID_MESSAGE(item, cost, owned, "レイドボス");
ns.api.otherEntityText.add(raidTicket);
const raidSource = summonRaid(raidTicket, 35, 117);
const raidMessage = StringUtil.convertHtml(raidSource, textStyle());
assert.equal(ns.api.stripTags(raidMessage.text), "消耗大型害虫通缉令 35\n要召唤突袭首领吗？\n大型害虫通缉令　持有量 117 → 82");
assert.equal(raidMessage.styles.default.fontFamily, ns.api.chineseFont);
assert.equal(raidMessage.styles.style_0.fill, "#FF0000");
assert.equal(raidMessage.styles.style_1.fill, "#FF0000");
ns.api.otherEntityText.delete(raidTicket);
const unknownRaidItem = "未収録の素材";
assert.equal(ns.api.stripTags(ns.api.translateRichSource(summonRaid(unknownRaidItem, 40, 12))),
  "消耗未収録の素材 40\n要召唤突袭首领吗？\n未収録の素材　持有量 12 → -28");

const box = templateFixture.BOX_GACHA_NOTICE_MESSAGE_75(gardener);
assert.match(box, /10 种普通奖池.*1 种可无限重置/u);
assert.match(box, /「巧匠园丁委托书」数量会增加/u);
assert.match(templateFixture.BOX_GACHA_NOTICE_MESSAGE_75("未収録の品"), /「未収録の品」/u);
assert.equal(templateFixture.GIGANTIC_PEST_LOG_JOIN_LINE_1("が"), '<FONT SIZE="12">が</FONT>');
assert.equal(templateFixture.GIGANTIC_PEST_LOG_NUM_LINE_1(flowerGem), '<FONT SIZE="12">華霊石</FONT>');
assert.equal(templateFixture.STAGE_LOG_ADD_GOLD(123), "获得金币 <font color='#FFFF00'>123</font>");
// Exercise the original-gacha path without changing the active in-game selection.
const gachaMode = ns.state.gachaTextMode;
ns.state.gachaTextMode = () => "original";
assert.match(substitute("GARDEN_SHOP_REQUIRE_POINT", gardener, 2), /^必要/u);
assert.match(templateFixture.BOX_GACHA_NOTICE_MESSAGE_75(gardener), /イベントガチャ/u);
assert.equal(ns.api.translateRichSource(raidSource), raidSource);
assert.equal(ns.api.translateRichSource("スタミナ　13　->　" + red + "5</font>"), "スタミナ　13　->　" + red + "5</font>");
ns.state.gachaTextMode = gachaMode;

const goldSuffix = '</FONT></P></TEXTFORMAT>';
const pestPrefix = '<FONT SIZE="12"></FONT><TEXTFORMAT LEFTMARGIN="5" RIGHTMARGIN="5" LEADING="-2" EMBEDFONTS="0">';
const yellow = '<FONT SIZE="12" LETTERSPACING="0" KERNING="0" COLOR="#FFFF00">';
assert.equal(ns.api.translateRichSource(pestPrefix + yellow + "3匹</FONT>討伐!</P></TEXTFORMAT>"),
  pestPrefix + "击败了 " + yellow + "3</FONT> 只！</P></TEXTFORMAT>");
const redCount = '<FONT SIZE="20" LETTERSPACING="0" KERNING="0"  COLOR="#ff0000" >';
const summon = '<FONT SIZE="20"></FONT>' + layoutPrefix + plainFont + "「華霊石」を「" + redCount + "4</FONT>」消費して<br>"
  + "進化・開花を召喚しますか？<br><br><br><br>「華霊石」所持数 10 -> " + redCount + "6</FONT><br><br>" + goldSuffix;
const localSummon = ns.api.translateRichSource(summon);
assert(localSummon.includes("消耗「华灵石」「" + redCount + "4</FONT>」<br>召唤"));
assert(localSummon.includes("「华灵石」持有量 10 → " + redCount + "6</FONT>"));
assert(ns.api.sameTags(summon, localSummon));
const noMaterial = "選択できる素材がありません\n<font color='0xFF0000'>原因：選択できる素材が1つもありません</font>";
assert.match(ns.api.translateRichSource(noMaterial), /^没有可选素材\n<font color='0xFF0000'>原因：连 1 个可选素材都没有/u);
assert.equal(
  ns.api.translateRichSource("選択できる素材がありません\n<font color='0xFF0000'>原因：これ以上レベルが上がりません</font>"),
  "没有材料可供选择\n<font color='0xFF0000'>原因：等级已达上限</font>"
);
assert.equal(
  ns.api.translateRichSource("選択できる素材がありません\n<font color='0xFF0000'>原因：対象のステータス上昇が限界に達しています</font>"),
  "没有材料可供选择\n<font color='0xFF0000'>原因：该属性的提升量已达上限</font>"
);
assert.equal(ns.api.transform("特命任務　シークレットガーデン"), "特命任务　秘密花园");
assert.equal(ns.api.transform("初級　シークレットガーデン探索"), "初级　秘密花园探索");
assert.equal(ns.api.transform("中級　シークレットガーデン探索"), "中级　秘密花园探索");
assert.equal(ns.api.transform("上級　シークレットガーデン探索"), "上级　秘密花园探索");
assert.equal(ns.api.transform("スキルレベル　Lv.5/5"), "技能等级　Lv.5/5");
assert.equal(ns.api.transform("スキルレベル Lv. 5/5"), "技能等级 Lv. 5/5");
const refineWarning = red + "※+8以上の装備が含まれています</font>";
const refine = layoutPrefix + plainFont.replace('SIZE="20"', 'SIZE="16"')
  + "華霊石を " + red + "4</font> 使用して、華霊石を " + red + "1</font> 精製しますか？<br>"
  + "華霊石に精製した装備はうしなわれます<br>" + refineWarning
  + '<br><font size="14">※1度に大量の精製を行うと、完了まで時間がかかる場合があります    </font>'
  + "<br><br><br><br><br>華霊石所持数 12 -> " + red + "8</font></P></TEXTFORMAT>";
const localizedRefine = ns.api.translateRichSource(refine);
assert.match(localizedRefine, /<font color='#ff0000'>※所选素材中含有强化至 \+8 或更高的装备<\/font>/u);
assert(ns.api.sameTags(refine, localizedRefine));

const master = new MasterData();
assert.equal(ns.state.entityReady,false);
master.SetMasterData();
assert.equal(ns.state.entityReady,true);
assert.equal(ns.state.skinReady,false);
master.setLoginMasterData();
assert.equal(ns.state.skinReady,true);
assert.equal(ns.api.translateBattleSkillDescription("無効化"),"无效化");

// The same item should not acquire a different name in the reward tooltip.
for (const [jp, cn] of [["しゃけ", "鲑鱼"], ["豚さん", "小猪"], ["花騎士の円卓", "花骑士圆桌"]]) {
  assert.equal(ns.api.getItemTranslation(jp), cn);
  assert.equal(ns.api.translateGameRewardName(context.root, jp), cn);
  assert.equal(ns.api.transform(jp, false, false, false, "original"), jp);
}
{
  const field = { nativeName: true };
  assert.equal(ns.api.translateBattleSkillField("Trance Stigma", field), "Trance Stigma");
  assert.equal(ns.api.translateBattleSkillField("Open the Wildcard！ Lv.5/5 発動率30%", field),
    "Open the Wildcard！ Lv.5/5 发动率 30%");
  const originalSkills = data.MasterBattleSkillDataList;
  const originalCharacters = data.MasterCharacterList;
  const whale = { MasterCharacterID: { value: 700000 }, Nickname: "斬撃型クジラ艇", BattleSkillID: 3000 };
  const other = { MasterCharacterID: { value: 999998 }, Nickname: "未収録", BattleSkillID: 9988 };
  try {
    data.MasterBattleSkillDataList = { Get: () => ({ strName: "クジラスラッシュ" }) };
    data.MasterCharacterList = { DataList: [whale] };
    ns.api.refreshMasterData(context.root);
    assert.equal(ns.api.translateBattleSkillField("クジラスラッシュ", field), "鲸刃斩");
    assert.equal(ns.api.transform("クジラスラッシュ"), "クジラスラッシュ");
    data.MasterCharacterList = { DataList: [whale, other] };
    ns.api.refreshMasterData(context.root);
    assert.equal(ns.api.translateBattleSkillField("クジラスラッシュ", field), undefined);
  } finally {
    data.MasterCharacterList = originalCharacters;
    data.MasterBattleSkillDataList = originalSkills;
    ns.api.refreshMasterData(context.root);
  }
}

function nativeHalfWidthLength(text) {
  return [...text].reduce((length, char) => {
    const code = char.charCodeAt(0);
    return length + (code < 0x7f || (code > 0xff61 && code < 0xff9f) ? 1 : char.length * 2);
  }, 0);
}
function nativeResize(field, baseY) {
  const length = Math.ceil(nativeHalfWidthLength(field.text) / 2);
  if (length <= 10 || field.style.fontSize === 15) {
    field.style.fontSize = length <= 10 ? 15 : 25 - length;
    field.y = baseY + 15 - field.style.fontSize;
  }
}
class SkillLayout extends Layouter {
  constructor(name) {
    super();
    this._layoutName = name;
    this.title = Object.assign(new PixiText("",{...textStyle(),fontSize:15,lineHeight:19,textBaseline:"middle"}),
      {y:6,scale:{x:1,y:1}});
    this.rate = Object.assign(new PixiText("Lv.5/5 発動率30%",{...textStyle(),fontSize:15,lineHeight:19,textBaseline:"middle"}),
      {x:535,y:6,anchor:{x:1}});
  }
  getText(name) { return name === "SkillsName" ? this.title : this.rate; }
}
class KnightDetail {
  constructor() { this.layouter = new SkillLayout("knight_detail_ref"); this._skillNamePositionY = 6; }
  getText(name) { return this.layouter.getText(name); }
  setResizeSkillName(name) {
    const field = this.getText(name);
    if (this._skillNamePositionY === -1) this._skillNamePositionY = field.y;
    nativeResize(field,this._skillNamePositionY);
  }
}
class KnightSkillPopUp {
  constructor() { this._layouter = new SkillLayout("knight_skill_mouse_over"); this._skillNamePositionY = 6; }
  setText(name,text) {
    const field = this._layouter.getText(name);
    if (name === "SkillsName") nativeResize(field,this._skillNamePositionY);
    field.text = text;
  }
}
const metric = {
  measureText(text,style) {
    return {maxLineWidth:nativeHalfWidthLength(text) * style.fontSize / 2,height:style.lineHeight || style.fontSize};
  },
};
context.PIXI.TextMetrics = metric;
const components = {SkillsName:"SkillsName",SkillsRate:"SkillsRate"};
const skillGame = {
  util:{Util:{GetCharLengthHalfCharacter:nativeHalfWidthLength}},
  scenedata:{SceneKnight:{KnightDetail,KnightSkillPopUp}},
  ui:{layout:{Layouter:SkillLayout}},
  consts:{
    layouts:{knight_detail_ref:"knight_detail_ref",knight_skill_mouse_over:"knight_skill_mouse_over"},
    components:{knight_detail_ref:components,knight_skill_mouse_over:components},
  },
};
const nativeDetailResize = KnightDetail.prototype.setResizeSkillName;
const nativePopupSet = KnightSkillPopUp.prototype.setText;
const referenceDetail = new KnightDetail();
const referencePopup = new KnightSkillPopUp();
ns.api.installLayouter(skillGame);
ns.api.installBattleSkillText(skillGame);
const detail = new KnightDetail();
const popup = new KnightSkillPopUp();
const extraLongLocal = "星光照耀的超长技能名称守护全体队员";
ns.state.catalog.character.entries["テスト用の長い技名"] = extraLongLocal;
for (const [source,expected,size] of [
  ["氷術・ネレイスドルフィン","冰术·海仙女之海豚",15],
  ["テスト用の長い技名",extraLongLocal,11],
  ["オータムナイトアート","秋夜艺术",15],
  ["未翻訳のとても長いテスト用技名","未翻訳のとても長いテスト用技名"],
  ["DUGS！","DUGS！"],
  ["テスト用の長い技名",extraLongLocal,11],
  ["氷術・ネレイスドルフィン","冰术·海仙女之海豚",15],
]) {
  referenceDetail.layouter.title.text = source;
  nativeDetailResize.call(referenceDetail, "SkillsName");
  nativePopupSet.call(referencePopup, "SkillsName", source);
  detail.getText("SkillsName").text = source;
  detail.setResizeSkillName("SkillsName");
  popup.setText("SkillsName",source);
  for (const layout of [detail.layouter,popup._layouter]) {
    const title = layout.getText("SkillsName");
    const rate = layout.getText("SkillsRate");
    assert.equal(title.updateText(false),expected);
    assert.equal(title.text,source);
    if (source === expected) {
      const native = layout === detail.layouter ? referenceDetail.layouter.title : referencePopup._layouter.title;
      assert.deepEqual([title.style.fontSize, title.y, title.scale.x], [native.style.fontSize, native.y, native.scale.x]);
      assert.equal(title.drawnStyle.fontFamily, native.style.fontFamily);
      assert.equal(title.drawnStyle.fontSize, native.style.fontSize);
      continue;
    }
    assert.equal(title.style.fontSize,size);
    assert.equal(title.drawnStyle.fontSize,size);
    assert.equal(title.y,6+15-size);
    assert.equal(title.drawnStyle.textBaseline,rate.drawnStyle?.textBaseline ?? rate.style.textBaseline);
    assert.deepEqual(Array.from(ns.getMeta(title).skill.bounds),[150,24,true]);
    const measured = metric.measureText(expected,title.drawnStyle);
    assert(measured.maxLineWidth * title.scale.x <= 150 && measured.height <= 24);
    if (expected === extraLongLocal) assert(title.scale.x < 1);
    else assert.equal(title.scale.x,1);
    rate.updateText(false);
    assert.equal(rate.drawnStyle.textBaseline,"middle");
    assert.deepEqual(Array.from(ns.getMeta(rate).bounds),[140,20,true]);
    assert.deepEqual([rate.x,rate.y,rate.anchor.x],[535,6,1]);
  }
}
// Evolution previews create new detail controllers over the same title and rate fields.
{
  const shared = new SkillLayout("knight_detail_ref");
  const preview = source => {
    const controller = new KnightDetail();
    controller.layouter = shared;
    controller._skillNamePositionY = -1;
    shared.title.text = source;
    controller.setResizeSkillName("SkillsName");
    return [shared.title.updateText(false), shared.title.style.fontSize, shared.title.y, shared.title.scale.x];
  };
  for (const [source, output] of [
    ["芽吹く希望と常春のプレゼント", "萌芽的希望与常春的礼物"],
    ["未翻訳のとても長いテスト用技名", "未翻訳のとても長いテスト用技名"],
    ["テスト用の長い技名", extraLongLocal],
  ]) {
    const initial = preview(source);
    assert.equal(initial[0], output);
    assert.equal(initial[2], shared.rate.y + 15 - initial[1]);
    for (let i = 0; i < 6; i++) assert.deepEqual(preview(source), initial);
    assert.deepEqual(preview("オータムナイトアート"), ["秋夜艺术", 15, shared.rate.y, 1]);
    assert.deepEqual(preview(source), initial);
  }
}
// The battle panel expands after its setter. A translated title must use the current width.
{
  class TestPanel {
    static SKILL_PANEL_DEFAULT_SIZE = 420;
    static TEXT_WIDTH_ADJUSTMENT = 40;
    _panel = { width: 420, height: 36 };
    _textNode = new PixiText("", { ...textStyle(), fontSize: 28, lineHeight: 36, textBaseline: "middle", trim: true });
    set skillName(value) { this._textNode.text = value; }
  }
  ns.api.installBattleSkillText({ scenedata: { SceneBattle: { SkillNamePanel: TestPanel } } });
  const panel = new TestPanel();
  const field = panel._textNode;
  panel.skillName = "テスト用の長い技名";
  panel._panel.width = 540;
  assert.equal(field.updateText(false), extraLongLocal);
  assert.equal(field.drawnStyle.fontSize, 28);
  assert.equal(field.drawnStyle.trim, true);
  assert.equal(field.drawnStyle.lineHeight, 36);
  assert.equal(field.drawnStyle.textBaseline, "middle");
  panel._panel.width = 420;
  field.updateText(false);
  assert(metric.measureText(extraLongLocal, field.drawnStyle).maxLineWidth <= 380);
  for (const name of ["DUGS！", "未収録のスキル"]) {
    panel.skillName = name;
    assert.equal(field.updateText(false), name);
    assert.equal(field.drawnStyle, field.style);
  }
  for (const whale of [false, true]) {
    const label = new PixiText("テスト用の長い技名", { ...textStyle(), fontSize: 14, lineHeight: 18, textBaseline: "middle" });
    const bounds = [whale ? 112 : 590, 21, true];
    const meta = ns.ensureMeta(label);
    meta.skill = { nativeName: true, bounds };
    if (whale) meta.whaleBounds = bounds;
    assert.equal(label.updateText(false), extraLongLocal);
    assert.equal(label.drawnStyle.lineHeight, 18);
    assert.equal(label.drawnStyle.textBaseline, "middle");
    assert(metric.measureText(extraLongLocal, label.drawnStyle).maxLineWidth <= bounds[0]);
    label.text = "DUGS！";
    label.updateText(false);
    assert.equal(label.drawnStyle, label.style);
  }
}
delete ns.state.catalog.character.entries["テスト用の長い技名"];
{
  class LoginBonusTaskFixture {
    createTalkBalloon(source) { this._talkBalloon = { text: new PixiText(source) }; }
  }
  const loginPrefs = { loginBonusCharacter: false };
  ns.api.installConfirmationTextBounds({ util: { LocalSaveData: { Instance: loginPrefs } }, scenedata: { SceneLoginBonus: { NormalLoginBonusTask: LoginBonusTaskFixture } } });
  // Actual normal-login response: kana and kanji differ from the audio transcript.
  const serifText = "お、なにやらプレゼントが用意されてますよ？\nそれもこれも団長さんがきっといいコだからですね～。\nって、あたしだって体張って頑張ってるんですから、\nもちろんあたしの分もありますよね？";
  const christmasLine = "哦，好像有人备了礼物呢。\n一定是因为团长是个乖孩子吧～\n等等，我也豁出去了，这么卖力，\n当然也有我的份吧？";
  const task = new LoginBonusTaskFixture();
  task._loginBonusCharacterData = { characterId: 110043, _data: { characterId: 110043, serifText, overrideLoginVoice: "" } };
  task.createTalkBalloon(serifText);
  const loginTranslate = ns.getMeta(task._talkBalloon.text).scope.translate;
  assert.equal(loginTranslate(serifText), christmasLine);
  assert.equal(loginTranslate(serifText.replaceAll("\n", "")), christmasLine);
  assert.equal(loginTranslate(serifText + "別の台詞です。"), serifText + "別の台詞です。");
  const variant = "ゲーム側の異なる表記です。";
  function renderLogin(id, override = "", deputy = false, source = variant) {
    loginPrefs.loginBonusCharacter = deputy;
    const fixture = new LoginBonusTaskFixture();
    fixture._loginBonusCharacterData = { characterId: id, _data: { characterId: id, overrideLoginVoice: override, serifText: source } };
    fixture.createTalkBalloon(source);
    return ns.getMeta(fixture._talkBalloon.text).scope.translate(source);
  }
  const resources = new Map();
  const anemoneKeys = new Set();
  for (const profile of ns.state.catalog.characters) {
    const voices = Object.entries(profile.loginBonusVoiceEntries ?? {});
    assert.ok(voices.filter(([key]) => key.startsWith("c/")).length <= 1);
    for (const row of profile.loginBonusReview ?? []) {
      if (!row.candidate || row.association === "client-resolved-audio") {
        assert.ok(profile.loginBonusVoiceEntries?.[row.audioResource.replace(/\.mp3$/, "")], row.audioResource);
      }
    }
    for (const [key, line] of voices) {
      const [kind, id, name] = key.split("/");
      assert.match(key, /^(?:c\/[1-9]\d*\/fkg_loginbonus|f\/[1-9]\d*\/fkg_\d{6}_loginbonus_forever)$/);
      if (kind === "f") assert.equal(name, "fkg_" + id.padStart(6, "0") + "_loginbonus_forever");
      assert.ok(line && line.split("\n").length <= 4);
      assert.ok(Object.values(profile.loginBonusEntries ?? {}).includes(line) ||
        profile.loginBonusReview?.some(row => row.audioResource === key && row.candidate?.zhCN === line), key);
      if (resources.has(key)) assert.equal(resources.get(key), line, key);
      resources.set(key, line);
      if (profile.baseName === "アネモネ") anemoneKeys.add(key);
      const override = kind === "f" ? "assets/voice/f/" + id.padStart(6, "0") + "/" + name + ".mp3?1.609.0" : "";
      for (const masterId of profile.masterCharacterIds) {
        assert.equal(renderLogin(masterId, override, !!override), line, key + " / " + masterId);
      }
    }
  }
  assert.equal(anemoneKeys.size, 18);
  assert.ok(anemoneKeys.has("f/79/fkg_000079_loginbonus_forever"));
  const forever = "assets/voice/f/000205/fkg_000205_loginbonus_forever.mp3?1.609.0";
  assert.equal(renderLogin(110043, "", false, serifText.replace("なにやら", "何やら").replace("いいコ", "いい子")), christmasLine);
  assert.equal(renderLogin(125003, "125007", true), resources.get("c/125007/fkg_loginbonus"));
  assert.equal(renderLogin(431009000), resources.get("c/131009/fkg_loginbonus"));
  assert.equal(renderLogin(125007000), resources.get("c/125007/fkg_loginbonus"));
  assert.equal(renderLogin(125007, forever, true), resources.get("f/205/fkg_000205_loginbonus_forever"));
  assert.equal(renderLogin(125007, forever), variant);
  assert.equal(renderLogin(125003, "110043", true), variant);
  assert.equal(renderLogin(110043, "event.mp3", true, serifText), serifText);
  assert.equal(renderLogin(142205001), variant);
  assert.equal(renderLogin(120029000), resources.get("c/120029/fkg_loginbonus"));
  for (const id of [120029001, 120047001, 120047002, 120047003, 112805001, 130301001, 153601001, 169607001, 120839001, 120851001, 130501001, 152703001, 121203001, 110407001, 111505000, 111505002, 142501001, 150601001, 111901001, 112803001, 152001001, 152801001, 113501001, 110401001, 141001001]) assert.equal(renderLogin(id), variant);
  assert.equal(renderLogin(165601001), resources.get("c/165601001/fkg_loginbonus"));
  loginPrefs.loginBonusCharacter = false;
  const reviewedIds = new Set();
  const audioClips = new Set();
  let active = 0;
  let pending = 0;
  const newYearLoginIds = [143507, 143509, 125013, 170017, 142019, 126407];
  for (const [index, profile] of newYearProfiles.entries()) {
    const key = "c/" + newYearLoginIds[index] + "/fkg_loginbonus";
    const [review] = profile.loginBonusReview;
    assert.equal(review.audioResource, key);
    assert.deepEqual(review.characterOrSkinIds, profile.masterCharacterIds);
    assert.ok(resources.get(key));
    for (const id of profile.masterCharacterIds) {
      assert.equal(renderLogin(id), resources.get(key));
      assert.equal(renderLogin(id, "event.mp3", true), variant);
    }
  }
  assert.notEqual(renderLogin(143507), renderLogin(143509));
  assert.equal(renderLogin(143507, "143509", true), resources.get("c/143509/fkg_loginbonus"));
  assert.equal(renderLogin(143509, "142019", true), variant);
  loginPrefs.loginBonusCharacter = false;
  for (const { masterCharacterIds, loginBonusReview, loginBonusEntries } of worldFlowerProfiles) {
    assert.ok(loginBonusReview?.length);
    for (const row of loginBonusReview) {
      audioClips.add((row.batch ?? "world-flower") + ":" + row.clip);
      const [source, expected] = row.candidate ? [row.candidate.ja, row.candidate.zhCN] :
        Object.entries(loginBonusEntries ?? {})[0] ?? [];
      assert.ok(source && expected && expected.split("\n").length <= 4);
      if (row.candidate) assert.equal(loginBonusEntries,undefined);
      for (const id of row.characterOrSkinIds) {
        assert.ok(masterCharacterIds.includes(id) && !reviewedIds.has(id));
        reviewedIds.add(id);
        const task = new LoginBonusTaskFixture();
        task._loginBonusCharacterData = { characterId: 1, _data: { characterSkinId: id } };
        task.createTalkBalloon(source);
        const { translate } = ns.getMeta(task._talkBalloon.text).scope;
        const repunctuated = source.replaceAll("。","。\n");
        assert.equal(translate(source),row.candidate ? source : expected);
        assert.equal(translate(repunctuated),row.candidate ? repunctuated : expected);
        const different = source + "別の台詞です。";
        assert.equal(translate(different),different);
        if (row.candidate) pending++; else active++;
      }
    }
  }
  assert.equal(audioClips.size,24);
  assert.equal(active,38);
  assert.equal(pending,7);
}
const originalJuzudama = parse(catalogRoot+"characters/juzudama.json");
const [thresholdSource,threshold] = originalJuzudama.abilities.find(([key]) => key.includes("30%未満"));
assert.equal(threshold,"[【5人】] 队伍成员因敌方攻击而使HP未满【30%】时，立即恢复【100%】HP（每场战斗【3次】）。");
assert.equal(ns.state.catalog.richEntries.get(ns.api.abilityKey(thresholdSource))[0],threshold);
assert.equal(ns.api.numbers(thresholdSource),ns.api.numbers(threshold));
const hpTitle = "HPが低いほど";
assert.equal(new PixiText(hpTitle).updateText(false),"HP越低");
for (const [source,localized] of [
  ["現在HPが低いほど効果が上昇する\n※このアビリティは「余剰回復率」に応じて上限が変動する","当前HP越低，效果越强。\n※该能力的上限会随溢出回复率变化。"],
  ["現在HPが低いほど効果が上昇する\n※このアビリティは「余剰回復率」の影響を受けない","当前HP越低，效果越强。\n※该能力不受溢出回复率影响。"],
]) {
  assert.equal(ns.api.transform(source),localized);
  for (const text of [source,source.replace("\n","<br>")]) {
    const style = textStyle();
    const field = new MultiStyleText(text,{default:style});
    assert.equal(field.updateText(false),localized);
    assert.equal(field.drawnFont,ns.api.chineseFont);
    assert.equal(ns.state.catalog.richEntries.get(ns.api.abilityKey(text))[1],474);
  }
}
const valentineAbility = "[5人][<id1>参戦</id1>]自身の<id2>HPが低いほど</id2><id3>スキルダメージ</id3>上昇:最大60%";
const valentineStyles = {default:textStyle(),id1:{fill:"green"},id2:{fill:"red"},id3:{fill:"blue"}};
const valentineLabel = new MultiStyleText(valentineAbility,valentineStyles);
assert.match(valentineLabel.updateText(false),/<id2>HP越低<\/id2>，<id3>技能伤害<\/id3>/u);
assert.equal(valentineLabel.textStyles.id2.fill,"red");

let nativePartyWraps=0;
const partyTextUtil={calcWordWrap(field) { nativePartyWraps++; field.text=field.text.replace(/\n/gu," "); }};
const abilityFields={AbilityDetailText:"AbilityDetailText"};
class AbilityLayout {
  constructor() {
    this._layoutName="knight_party_detail_ability_item";
    this.fields=new Map();
  }
  getText(name) {
    if (!this.fields.has(name)) this.fields.set(name,Object.assign(new PixiText(),{children:[]}));
    return this.fields.get(name);
  }
}
class PartyAbilityBase {
  constructor() { this._layouter=new AbilityLayout(); }
  build(name,source) {
    const field=this._layouter.getText(name);
    field.text=source;
    partyTextUtil.calcWordWrap(field);
    assert(field.text.split("\n").length<3,"native resize loop would repeat");
    const html=StringUtil.makeHTMLTextColor(field.text,/[0-9]+%/gu,16);
    const result=StringUtil.convertHtml(html,field.style);
    return new MultiStyleText(result.text,result.styles);
  }
  getMultiStyleText(source) { return this.build("AbilityDetailText",source); }
  setText(name,source) { this._layouter.getText(name).children=[this.build(name,source)]; }
  onClickQuestionButton() { this.setText("AbilityDetailText",this.source); }
  createAbilityIconList(source) {
    const label=new MultiStyleText(source,{default:textStyle()});
    label.updateText(false);
    return label;
  }
}
class PartyCharacterAbility extends PartyAbilityBase {}
class PartyEquipmentAbility extends PartyAbilityBase {}
class PartyFlowerMemoryAbility extends PartyAbilityBase {}
class EquipSetEffectPopup2v2 {
  constructor(source, tagged = source, styles = {default:textStyle()}) {
    this.source=source;
    this.tagged=tagged;
    this.styles=styles;
    this._layouter=new AbilityLayout();
    for (const name of ["SuffixText1","SuffixText2"]) this._layouter.getText(name).width=20;
  }
  spriteSheetComplete() {
    this._frame={x:0,children:[{originalText:this.source,x:30,multiStyleText:new MultiStyleText(this.tagged,this.styles)}]};
  }
}
const partyGame={
  scenedata:{
    SceneWorkRoom:{ItemListElement:class {}},
    SceneExchange:{ExchangeListElement:class {}},
    SceneKnight:{KnightPartyDetailAbilityListItemBase:PartyAbilityBase,KnightPartyDetailAbilityListItem:PartyCharacterAbility,
      KnightPartyDetailEquipSetEffectListItem:PartyEquipmentAbility,KnightPartyDetailFMAbilityListItem:PartyFlowerMemoryAbility},
    EquipSetEffectPopup2v2,
  },
  util:{PixiTextUtil:partyTextUtil},
  ui:{layout:{Layouter:AbilityLayout}},
  consts:{
    layouts:{knight_party_detail_ability_item:"knight_party_detail_ability_item"},
    components:{knight_party_detail_ability_item:abilityFields,equip_set_effect_popup_v2:{SuffixText1:"SuffixText1",SuffixText2:"SuffixText2"}},
  },
};
ns.api.installItemTextLayout(partyGame);
ns.api.installLayouter(partyGame);
ns.api.installBattleSkillText(partyGame);
const fmSource="※アビリティによって追加された属性は対象外";
const equipmentSource="スキルダメージ上昇:35%";
for (const [type,source,copy] of [
  [PartyCharacterAbility,"[5人][【参戦】]自身の【HPが低いほど】【スキルダメージ】上昇:最大60%","[5人][参战] 自身HP越低，技能伤害提升越多，最多提升60%。"],
  [PartyEquipmentAbility,equipmentSource,"技能伤害提升 35%"],
  [PartyFlowerMemoryAbility,fmSource,"※能力附加的属性不计。"],
  [PartyFlowerMemoryAbility,"※3体なら4%、2体なら8%、1体なら12%上昇","※3 个敌人时提升 4%，2 个时提升 8%，1 个时提升 12%。"],
]) {
  const row=new type();
  row.source=source;
  const first=row.getMultiStyleText(source);
  row.setText("AbilityDetailText",source);
  row.onClickQuestionButton();
  const field=row._layouter.getText("AbilityDetailText");
  assert.deepEqual(Array.from(ns.getMeta(field).bounds),[590,50]);
  for (const label of [first,...field.children]) {
    assert.equal(ns.api.stripTags(label.text),copy);
    assert.equal(ns.api.stripTags(label.updateText(false)),copy);
    assert.equal(label.textStyles.default.fontFamily,ns.api.chineseFont);
    assert.equal(ns.getMeta(label).richWrapWidth,586);
    assert(label.width<=590 && label.height<=50);
    if (copy.includes("%")) assert(Object.values(label.textStyles).some(style=>style.fill==="#00FF00"));
  }
}
assert.equal(nativePartyWraps,0);
const protectedPartyRow=new PartyCharacterAbility();
protectedPartyRow._userCharacterData={Master:{Nickname:"未収録テスト花騎士"}};
ns.api.otherEntityText.add(protectedPartyRow._userCharacterData.Master.Nickname);
const protectedAbility=protectedPartyRow.getMultiStyleText(equipmentSource);
assert.equal(ns.api.stripTags(protectedAbility.text),equipmentSource);
assert.equal(protectedAbility.textStyles.default.fontFamily,"migmix1M");
const sharedAbility="[5人][【参戦】]自身の【HPが低いほど】【スキルダメージ】上昇:最大60%";
const protectedSummary=protectedPartyRow.createAbilityIconList(sharedAbility);
assert.equal(protectedSummary.updateText(false),sharedAbility);
assert.equal(protectedSummary.drawnFont,"migmix1M");
const knownLabel="★6 已收录测试花骑士";
protectedPartyRow._userCharacterData.Master.getDressNameAndRealityText=()=>knownLabel;
ns.api.characterNames.set(knownLabel,"已收录测试花骑士");
assert.equal(protectedPartyRow.createAbilityIconList(sharedAbility).drawnFont,ns.api.chineseFont);
ns.api.characterNames.delete(knownLabel);
ns.api.otherEntityText.delete(protectedPartyRow._userCharacterData.Master.Nickname);
const nativeMode=ns.state.gachaTextMode;
ns.state.gachaTextMode=()=> "original";
assert.equal(ns.api.stripTags(new PartyEquipmentAbility().getMultiStyleText(equipmentSource).text),equipmentSource);
ns.state.gachaTextMode=nativeMode;
assert.equal(nativePartyWraps,2);
const setPopup=new EquipSetEffectPopup2v2(equipmentSource);
setPopup.spriteSheetComplete();
const setLabel=setPopup._frame.children[0].multiStyleText;
assert.equal(ns.api.stripTags(setLabel.updateText(false)),"技能伤害提升 35%");
assert.equal(setLabel.drawnFont,ns.api.chineseFont);
assert.equal(setLabel.textStyles.default.fontFamily,ns.api.chineseFont);
assert.equal(setLabel.textStyles.setEffect.fill,"#00FF00");
assert(setPopup._layouter.getText("SuffixText1").x>=30+setLabel.width);
const powerSetPopup=new EquipSetEffectPopup2v2("　　HPを維持可能:最大HPの300%まで ",
  "　　<id93>HPを維持可能</id93>:最大HPの<other>300%</other>まで ",
  {default:textStyle(),id93:{fill:"#00b0f0"},other:{fill:"#00FF00"}});
powerSetPopup.spriteSheetComplete();
const powerSetLabel=powerSetPopup._frame.children[0].multiStyleText;
assert.equal(powerSetLabel.updateText(false),"　　<id93>HP维持上限</id93>为最大 HP 的 <other>300%</other>");
assert.equal(powerSetLabel.textStyles.default.fontFamily,ns.api.chineseFont);
assert.equal(powerSetLabel.textStyles.id93.fill,"#00b0f0");
assert.equal(powerSetLabel.textStyles.other.fill,"#00FF00");
assert(powerSetPopup._layouter.getText("SuffixText1").x>=30+powerSetLabel.width);



class RewardListLayout {
  constructor() { this.rows=[]; }
  addBasicListParameter(parameter) { this.rows.push(parameter); }
}
class ClaimAllDialog {
  constructor(lines) { this.lines=lines; this.list=new RewardListLayout(); }
  messageLenDivisinList() { return this.lines; }
  initialList() {
    for (const line of this.messageLenDivisinList()) this.list.addBasicListParameter(new ClaimRowParameter(line));
  }
}
class ClaimRow {
  constructor(message) { this.message=message; this._layouter={getText:()=>this.label}; }
  onLoadCompleteLayout() {
    const converted=StringUtil.convertHtml(this.message,textStyle());
    return this.label=new MultiStyleText(converted.text,converted.styles);
  }
}
class ClaimRowParameter {
  constructor(text) { this.text=text; }
  create(sync) {
    const row=new ClaimRow(this.text);
    if (sync) row.onLoadCompleteLayout();
    return row;
  }
}
const rewardGame={
  ...context.root,
  scenes:{SceneDialogItemGetAll:ClaimAllDialog,OneLineMessageListParameter:ClaimRowParameter},
  scenedata:{OneLineMessage:ClaimRow},
  ui:{layout:{ListView:RewardListLayout}},
  consts:{components:{dialog_text_frame:{message:"message"}}},
};
ns.api.installItemGetAll(rewardGame);
context.PIXI.TextStyle=class { constructor(options) { Object.assign(this,options); } };
context.PIXI.TextMetrics={measureText(text,style) {
  const lines=text.split("\n");
  return {maxLineWidth:Math.max(...lines.map(line=>line.length*style.fontSize)),height:lines.length*(style.lineHeight||style.fontSize)};
}};
const longReward="很长的奖励名称".repeat(11);
const rawReward="極めて長い試験用報酬名";
const missions=ns.state.catalog.ui.missions.rewards;
missions.set(ns.api.compact(rawReward),longReward);
data.MasterItemList.DataList.push({strName:rawReward,ItemCategoryID:7});
rewardGame.net={constant:{Common:{ITEM_CATEGORY_ID_CHARACTER:1,ITEM_CATEGORY_ID_EQUIPMENT:2}}};
{
  const eventRewards = new ClaimAllDialog(["バウンティマネー × 150", "大物害虫の手配書 × 25",
    "スキップチケット × 3", "強化精霊召喚キー × 10", "スキップチケット × 5", "水影の秘石の欠片 × 6"]);
  eventRewards.initialList();
  assert.deepEqual(eventRewards.list.rows.map(row => row.text), ["赏金 × 150", "大型害虫通缉令 × 25",
    "扫荡券 × 3", "强化精灵召唤钥匙 × 10", "扫荡券 × 5", "水影秘石碎片 × 6"]);
}
const directReward="----以下はプレゼントボックスに含まれません----";
const batchDialog=new ClaimAllDialog([directReward,rawReward+" × 1000","未収録の交換品 × 1"]);
batchDialog.initialList();
const [firstParameter,longParameter,unlistedParameter]=batchDialog.list.rows;
assert.equal(firstParameter.text,"以下奖励直接发放");
assert.equal(firstParameter.create(true).label.textStyles.default.fontFamily,ns.api.chineseFont);
const longLabel=longParameter.create().onLoadCompleteLayout();
assert.equal(longLabel.text,longReward+" × 1000");
assert.equal(longLabel.textStyles.default.fontFamily,ns.api.chineseFont);
assert(longLabel.scale.x<1 && longLabel.width<=730 && longLabel.height<=26);
const secondDialog=new ClaimAllDialog(["未収録の交換品 × 1"]);
secondDialog.initialList();
assert.equal(secondDialog.list.rows[0].create(true).label.textStyles.default.fontFamily,"migmix1M");
const multiRow=unlistedParameter.create();
multiRow.message=firstParameter.text+"\n未収録の交換品 × 1";
assert.equal(multiRow.onLoadCompleteLayout().textStyles.default.fontFamily,ns.api.chineseFont);
assert.equal(multiRow.label.text,multiRow.message);
const unrelatedRow=new ClaimRow(firstParameter.text);
assert.equal(unrelatedRow.onLoadCompleteLayout().textStyles.default.fontFamily,"migmix1M");
assert.equal(ns.state.activeRichReward,undefined);
missions.delete(ns.api.compact(rawReward));
data.MasterItemList.DataList.pop();



class AutoCenteringText {
  constructor(source) {
    this._text=source;
    this._textField=new PixiText(source,{
      ...textStyle(),
      toFontString() { return this.fontWeight+" "+this.fontSize+"px "+this.fontFamily; },
    });
  }
  autoFitFontSize() {
    const field=this._textField;
    this.layoutFont=field.style.fontFamily;
    this.measuredFont=context.PIXI.TextMetrics.measureFont(field.style.toFontString());
    field.style.fontSize=18;
    field.text=this._text.replace("：", "：\n");
    return field;
  }
}
context.PIXI.TextMetrics.measureFont=font=>font;
ns.api.installFontMetrics(context.PIXI.TextMetrics);
ns.api.installAutoFit(AutoCenteringText.prototype);
const alreadyLocal=StringUtil.substitute(context.root.TEXT.GARDEN_SHOP_REQUIRE_POINT,gardener,3);
assert(ns.api.isTemplateOutput(alreadyLocal));
const centered=new AutoCenteringText(alreadyLocal);
centered.autoFitFontSize();
assert.equal(centered.layoutFont,ns.api.chineseFont);
assert.match(centered.measuredFont,/migmix1M$/u);
assert.equal(centered._textField.style.fontSize,18);
assert.equal(centered._textField.text,alreadyLocal);
assert.notEqual(ns.getMeta(centered._textField).fitted.output,alreadyLocal);
assert.equal(centered._textField.updateText(false),ns.getMeta(centered._textField).fitted.output);
const originalCentered=new AutoCenteringText("未収録の説明");
originalCentered.autoFitFontSize();
assert.equal(originalCentered.layoutFont,"migmix1M");



class CommonMiniPopup {
  static create() { return new this(); }
  constructor() {
    this._isLayoutComplete=true;
    this._defaultWidth=286;
    this._defaultHeight=50;
    this.window={width:286,height:50};
    this.content=Object.assign(new PixiText(),{x:5,y:5});
    Object.defineProperties(this.content,{
      width:{get() { this.updateText(false);return Math.max(...this.text.split("\n").map(line=>line.length*this.drawnStyle.fontSize)); }},
      height:{get() { this.updateText(false);return this.text.split("\n").length*this.drawnStyle.lineHeight; }},
    });
  }
  setContent(source,size=14) {
    Object.assign(this.content.style,{fontSize:size,lineHeight:size+2});
    this.content.text=source;
    this.window.width=this._defaultWidth;
    this.window.height=this._defaultHeight;
  }
}
ns.api.installPopups({scenedata:{CommonMiniPopup},consts:{layouts:{
  world_search_dialog:"world_search_dialog",dialog_world_search_result:"dialog_world_search_result",
}}});
const mini=new CommonMiniPopup();
ns.api.rewardPopupTranslations.set(mini,name=>name==="華霊石" ? "华灵石" : undefined);
for (const [source,expected] of [
  ["華霊石","华灵石"],
  [alreadyLocal,alreadyLocal],
]) {
  mini.setContent(source);
  assert.equal(mini.content.updateText(false),expected);
  assert.equal(mini.content.drawnStyle.fontFamily,ns.api.chineseFont);
  assert(mini.window.width>=mini.content.x+mini.content.width+6);
}
const tallCopy=Array.from({length:5},()=> "一段超过默认气泡宽度的帮助说明，字号需要保持十四像素。").join("\n");
ns.api.rewardPopupTranslations.set(mini,()=>tallCopy);
mini.setContent("長い説明");
assert.equal(mini.content.updateText(false),tallCopy);
assert.equal(mini.content.drawnStyle.fontFamily,ns.api.chineseFont);
assert.equal(mini.content.drawnStyle.fontSize,14);
assert(mini.window.width>=mini.content.x+mini.content.width+6);
assert(mini.window.height>=95 && mini.window.height>=mini.content.y+mini.content.height+6);
ns.api.rewardPopupTranslations.delete(mini);
mini.setContent("未収録の説明");
assert.equal(mini.content.updateText(false),"未収録の説明");
assert.equal(mini.content.drawnStyle.fontFamily,"migmix1M");
assert.deepEqual(mini.window,{width:286,height:50});
const worldPreview=CommonMiniPopup.create({_layoutName:"world_search_dialog"});
const worldResult=CommonMiniPopup.create({_layoutName:"dialog_world_search_result"});
const worldDiamond="最高級ダイアモンド";
const worldGiftDescription="キャラクターに贈ることで「好感度」を上昇することができます";
const worldUnknownEquip="未収録の探索装備";
const worldItems = new Map([
  [1, { strName: worldDiamond, Description: worldGiftDescription }],
  [2, { strName: worldUnknownEquip, Description: worldGiftDescription }],
  [3, { strName: "献身的な愛の耳飾り", Description: "※ヘリオトロープのみ装備可" }],
  [4, { strName: worldDiamond, Description: worldGiftDescription, MasterEquipExclusiveValue: [999991] }],
]);
class SearchPreview {
  itemPopup = worldPreview;
  itemList = { eventIconMouseOver: { dispatch: e => this.itemPopup.setContent(e.source) } };
  setPopupEvent() {}
}
class SearchResult {
  itemPopup = worldResult;
  itemIconList = [];
  onMouseOverEvent(e) { this.itemPopup.setContent(e.source); }
}
class PackDetail {
  itemPopup = new CommonMiniPopup();
  displayItemPopup(e) { this.itemPopup.setContent(e.source); }
}
ns.api.installPopups({
  scenes: { SceneWorldSearchDialog: SearchPreview, SceneDialogWorldSearchResult: SearchResult,
    SceneDialogItempackDetails: PackDetail },
  masterdata: { MasterData: { Instance: { MasterItemList: { Get: id => worldItems.get(id) } } } },
});
const previewScene = new SearchPreview(), resultScene = new SearchResult(), packScene = new PackDetail();
previewScene.setPopupEvent();
const previewReward = (source, id) => previewScene.itemList.eventIconMouseOver.dispatch({
  source, valueAny: { displayObject: { loadedMasterItemId: id } },
});
const resultReward = (source, id) => {
  resultScene.itemIconList[0] = { loadedMasterItemId: id };
  resultScene.onMouseOverEvent({ source, currentTarget: { name: "0" } });
};
for (const [popup, source, expected] of [
  [worldPreview, worldDiamond+"  所持数:1913\n"+worldGiftDescription, "顶级钻石  持有量:1913\n赠送给角色可提升好感度。"],
  [worldPreview, worldUnknownEquip+"  所持数:1,913\n"+worldGiftDescription, worldUnknownEquip+"  持有量:1,913\n"+worldGiftDescription],
  [worldResult, worldDiamond+"\n"+worldGiftDescription, "顶级钻石\n赠送给角色可提升好感度。"],
  [worldResult, worldUnknownEquip+"\n"+worldGiftDescription, worldUnknownEquip+"\n"+worldGiftDescription],
  [worldPreview, "未収録の花騎士\n探索力：12,345 (国家ボーナス +6,789) ", "未収録の花騎士\n探索力：12,345（国家加成 +6,789）"],
  [worldResult, "献身的な愛の耳飾り\n※ヘリオトロープのみ装備可", "奉献之爱的耳饰\n※仅天芥菜可装备"],
  [mini, worldDiamond+"  所持数:1913\n"+worldGiftDescription, worldDiamond+"  所持数:1913\n赠送给角色可提升好感度。"],
]) {
  const id = source.startsWith(worldDiamond) ? 1 : source.startsWith(worldUnknownEquip) ? 2 : 3;
  if (popup === worldResult) resultReward(source, id);
  else if (popup === worldPreview && source.includes("所持数")) previewReward(source, id);
  else popup.setContent(source);
  assert.equal(popup.content.updateText(false),expected);
}
const diamondSource = worldDiamond + "\n" + worldGiftDescription;
for (const id of [4, undefined, 2, 1, 4]) {
  resultReward(diamondSource, id);
  packScene.displayItemPopup({ source: diamondSource }, id);
  for (const popup of [worldResult, packScene.itemPopup]) {
    assert.equal(popup.content.updateText(false), id !== 4 ? "顶级钻石\n赠送给角色可提升好感度。" : diamondSource);
  }
}
const ownedDiamond = worldDiamond + "  所持数:1\n" + worldGiftDescription;
previewReward(ownedDiamond, 4);
assert.equal(worldPreview.content.updateText(false), worldDiamond + "  持有量:1\n" + worldGiftDescription);
worldPreview.setContent(ownedDiamond);
assert.equal(worldPreview.content.updateText(false), "顶级钻石  持有量:1\n赠送给角色可提升好感度。");
worldPreview.setContent("古代バナナ遺跡(霊獣 命、覚醒竜)");
assert.equal(worldPreview.content.updateText(false), "古代香蕉遗迹（灵兽 命之安瓿、觉醒龙）");
const [worldCharacterName, worldCharacterTranslation] = ns.state.catalog.character.nameLabels.entries().next().value;
worldPreview.setContent(worldCharacterName+"\n探索力：12,345");
assert.equal(worldPreview.content.updateText(false),worldCharacterTranslation+"\n探索力：12,345");



const fakeElement=() => ({style:{},dataset:{}});
const domDialog={
  _overlayElement:null,
  open(message,callback) {
    if (this._overlayElement) return;
    const font=Object.assign(fakeElement(),{textContent:message});
    this._overlayElement={querySelector:()=>font};
    this.callback=callback;
  },
};
class ModalWindow {
  createInfotmationElement(url,title,callback) {
    this.args=[url,title,callback];
    const heading=Object.assign(fakeElement(),{textContent:title});
    return {querySelector:()=>heading};
  }
}
class HTMLForm {
  open(value) {
    this._textInputForm={value};
    this._okButton=Object.assign(fakeElement(),{type:"button",value:"OK"});
  }
}
class DomTextInput {
  setInputText(...args) {
    this.inputText={value:args[5]};
    this.spanElement=Object.assign(fakeElement(),{firstChild:{nodeType:3,nodeValue:args[6]},lastChild:this.inputText});
  }
}
class FairyTextInput {
  constructor() {
    const attrs={};
    this.$util={$setProperty:(name,value)=>attrs[name]=value,$input:{inputElement:fakeElement()}};
    this.attrs=attrs;
    this.text="テキストを入力";
  }
  set promptText(value) { this.$util.$setProperty("placeholder",value); }
}
const domeGame={UIcomponent:{dialog:{HtmlDialog:domDialog}},scenes:{SceneModalWindow:ModalWindow},
  scenedata:{SceneTextInputForm:{HTMLForm}},ui:{parts:{DomTextInput}}};
ns.api.installDomDialogs(domeGame);
ns.api.installInputHints(domeGame,FairyTextInput);
const callback=()=>{};
domDialog.open("イベントは終了しました",callback);
assert.equal(domDialog._overlayElement.querySelector().textContent,ns.api.transform("イベントは終了しました"));
assert.notEqual(domDialog._overlayElement.querySelector().textContent,"イベントは終了しました");
assert.equal(domDialog._overlayElement.querySelector().style.fontFamily,ns.api.chineseFont);
assert.equal(domDialog.callback,callback);
const modal=new ModalWindow();
assert.equal(modal.createInfotmationElement("url","無効化",callback).querySelector().textContent,"禁用");
assert.deepEqual(modal.args,["url","禁用",callback]);
const form=new HTMLForm(), captionInput=new DomTextInput(), fairy=new FairyTextInput();
form.open("無効化");
captionInput.setInputText(0,0,80,20,callback,"無効化","テキストを入力");
fairy.promptText="テキストを入力";
assert.equal(form._okButton.value,"确定");
assert.equal(form._textInputForm.value,"無効化");
assert.equal(captionInput.spanElement.firstChild.nodeValue,"输入文本");
assert.equal(captionInput.spanElement.lastChild.value,"無効化");
assert.equal(fairy.text,"テキストを入力");
assert.equal(fairy.attrs.placeholder,"输入文本");
assert.equal(fairy.attrs["data-fkg-hint"],"true");
fairy.promptText="未登録の表示";
assert.equal(fairy.$util.$input.inputElement.placeholder,"未登録の表示");
assert.equal(fairy.$util.$input.inputElement.dataset.fkgHint,undefined);
ns.state.fontReady=false;
domDialog._overlayElement=null;
domDialog.open("イベントは終了しました",callback);
assert.equal(domDialog._overlayElement.querySelector().textContent,ns.api.transform("イベントは終了しました"));
assert.equal(domDialog._overlayElement.querySelector().style.fontFamily,undefined);
ns.state.fontReady=true;

const guardedSlots = {
  knight_detail_ref_window:["DetailWindowText",[500,240]],
  knight_right_equipsynthesis:["Description",[295,80]],
  equip_evolution_item:["EquipText",[708,80]],
  garden_insect_popup:["DummyText",[100,20,true]],
  dialog_full_skip_synopsis:["MESSAGE",[620,115]],
  dialog_swan_boat_eventpage_tipster_mini:["TEXT_PERSONAL_3",[384,51]],
};
const guardedWrap={calls:0,calcWordWrap(field) { this.calls++; field.text+="\n原版分行"; }};
class GuardedLayout {
  constructor(layout) { this._layoutName=layout; this.field=new PixiText(); }
  getText() { return this.field; }
}
class GuardedDetail extends GuardedLayout {
  set detailText(description) { guardedWrap.calcWordWrap(description.multiStyleText); }
}
class NewsParam {
  createBase() { const row=Object.assign(new PixiText(this.textSubB),{name:"title"});guardedWrap.calcWordWrap(row);return row; }
}
class PresentParam {
  create() {
    const row=Object.assign(new PixiText(this.textSubA,{...textStyle(),wordWrapWidth:this.width ?? 385}),{name:"subA",y:this.y ?? 36});
    guardedWrap.calcWordWrap(row);
    const date = new PixiText(this.textSubB ?? "");
    row.getChildByName = name => name === "subB" ? date : undefined;
    return row;
  }
}
class RaceLayer {
  createTipsterIconMouseOverPopupExplanationText(text) {
    const field=Object.assign(new PixiText(text),{y:21});
    this._tipsterIconMouseOverPopupExplanationText=field;
    guardedWrap.calcWordWrap(field);
    return field;
  }
}
class GachaSide {
  constructor() { this.field=new PixiText(); }
  getText() { return this.field; }
  setCharacterAbilityDescriptionText(text) { this.field.text=text;guardedWrap.calcWordWrap(this.field);return this.field; }
}
const exchangeSelection = { selectData: null };
class ExchangeItemInfo extends GuardedLayout {
  constructor() {
    super("exchange_right_item");
    this._description = this.getText("Description");
  }
  show() {
    this._description.text = exchangeSelection.selectData.itemDescription;
    guardedWrap.calcWordWrap(this._description);
  }
}
const wrapGame={util:{PixiTextUtil:guardedWrap,StringUtil:{conversionString: text => text}},scenedata:{SceneWorkRoom:{ItemListElement:class{}},
  SceneExchange:{ExchangeListElement:class{},ExchangeItemInfo,Exchange:{instance:exchangeSelection}},SceneKnight:{RightSpaceGachaCharaInfo:GachaSide},
  SceneEventPage:{SwanBoatRaceLayer:RaceLayer}},
  ui:{layout:{Layouter:GuardedLayout,BasicListParameter:{TEXT_SUB_A:"subA",TEXT_SUB_B:"subB"},NewsListParameter:NewsParam,PresentListParameter:PresentParam}},
  consts:{components:{},layouts:Object.fromEntries([...Object.keys(guardedSlots),"exchange_right_item","knight_right_equipinfo","knight_right_equipsale","knight_right_equipsynthesis"].map(name=>[name,name]))}};
ns.api.installItemTextLayout(wrapGame);
ns.api.installLayouter(wrapGame);
ns.api.installWrapBounds(wrapGame);
{
  class MaterialLayout extends GuardedLayout {}
  class KnightDetailBase {
    constructor(layouter = new MaterialLayout("knight_detail_ref")) {
      this.layouter = layouter;
      this.txtSingleLineNameFontSize = 20;
    }
    getText(key) { return this.layouter.getText(key); }
    setCharacterNameText(source) {
      const title = this.getText("Name");
      title.text = source;
      title.style.fontSize = `${this.txtSingleLineNameFontSize}px`;
      title._width = 0;
      title.scale.x = 1;
      const rendered = title.updateText(true);
      title.dirty = false;
      return rendered;
    }
  }
  class KnightDetailMaterial extends KnightDetailBase {}
  class KnightDetailStatus extends KnightDetailBase {}
  const materialGame = {
    ui: { layout: { Layouter: MaterialLayout } },
    scenedata: { SceneKnight: { KnightDetailMaterial, KnightDetailStatus } },
    consts: { layouts: { knight_detail_ref: "knight_detail_ref" }, components: { knight_detail_ref: { Name: "Name" } } },
  };
  ns.api.installLayouter(materialGame);
  ns.api.installMaterialStorage(materialGame);
  const sharedLayout = new MaterialLayout("knight_detail_ref");
  const materialDetail = new KnightDetailMaterial(sharedLayout);
  const statusDetail = new KnightDetailStatus(sharedLayout);
  const name = materialDetail.getText("Name");
  name.scale = { x: 1, y: 1 };
  assert.equal(ns.getMeta(name).entity, "character");
  for (const [source, expected] of [
    ["紫のナーエの感謝の気持ち", "紫色娜艾的谢礼"],
    ["霊獣 命のアンプルゥ・上", "灵兽 命之安瓿·上"],
    ["強化霊 赤のマニュ5才", "强化灵 红色玛纽 5 岁"],
    ["ウサギゴケの技花", "兔兔苔的技花"],
    ["ウサギゴケの装花", "兔兔苔的装花"],
    ["未収録の素材名", "未収録の素材名"],
    ["覚醒竜　センティ", "觉醒龙 森蒂"],
    ["パディントン", "帕丁顿"],
  ]) {
    assert.equal(materialDetail.setCharacterNameText(source), expected);
    assert.equal(name.updateText(), expected);
    assert.equal(name.text, source);
    assert.equal(name.drawnStyle.fontFamily, expected === source ? textStyle().fontFamily : ns.api.chineseFont);
    if (expected !== source) assert.equal(typeof name.drawnStyle.fontSize, "number");
  }
  // 1. Late font load: native width clamp & resizeExchangeItemNameText shrink are both cleanly recovered.
  ns.state.fontReady = false;
  const gift = "紫のナーエの感謝の気持ち";
  assert.equal(materialDetail.setCharacterNameText(gift), gift);
  name.style.fontSize = 15;
  name._width = 240;
  name.scale.x = 1.67;
  name.dirty = false;
  ns.state.fontReady = true;
  assert.equal(name.updateText(true), "紫色娜艾的谢礼");
  assert.equal(name._width, 0);
  assert.equal(name.scale.x, name.scale.y);
  assert.equal(name.drawnStyle.fontSize, 20);

  // 2. Untranslated long material preserves native clamp and hits cache on subsequent frames.
  materialDetail.setCharacterNameText("未収録の素材名");
  name._width = 240;
  name.scale.x = 0.9;
  name.dirty = false;
  const originalTranslate = ns.getMeta(name).scope.translate;
  let translateCalls = 0;
  ns.getMeta(name).scope = { translate(source) { translateCalls++; return originalTranslate(source); } };
  name.updateText(true);
  assert.equal(translateCalls, 0);
  assert.equal(name._width, 240);
  assert.equal(name.scale.x, 0.9);
  ns.getMeta(name).scope = { translate: originalTranslate };

  // 3. Ultra-long translated title exceeding 240px even at minFontSize=12 stays clamped proportionally.
  name.texture = { orig: { width: 280, height: 18 } };
  name.scale.x = 1;
  name.scale.y = 1;
  materialDetail.setCharacterNameText("トリカブト(天つ花の令嬢)の技花");
  assert.equal(name._width, 0);
  assert(Math.abs(name.scale.x - 240 / 280) < 1e-6);
  assert.equal(name.scale.x, name.scale.y);
  name.dirty = false;
  name.updateText(true);
  assert(Math.abs(name.scale.x - 240 / 280) < 1e-6);
  // Switching back to a short title restores scale to 1.
  name.texture = { orig: { width: 120, height: 22 } };
  materialDetail.setCharacterNameText("パディントン");
  assert.equal(name.scale.x, 1);
  assert.equal(name.scale.y, 1);
  delete name.texture;

  // 4. Shared Layouter switching from KnightDetailMaterial to KnightDetailStatus restores character protection.
  assert.equal(statusDetail.setCharacterNameText("霊獣 命のアンプルゥ・上"), "霊獣 命のアンプルゥ・上");
  assert.equal(ns.getMeta(name).entity, "character");
  assert.equal(ns.getMeta(name).scope, undefined);
  assert.equal(statusDetail.setCharacterNameText("パディントン"), "帕丁顿");

  const characterName = new MaterialLayout("knight_detail_ref").getText("Name");
  characterName.text = "霊獣 命のアンプルゥ・上";
  assert.equal(characterName.updateText(), characterName.text);
}
const exchangeItemInfo = new ExchangeItemInfo();
const exchangeField = exchangeItemInfo._description;
const smallHeartDetail = "集めると、好感度・咲を解放可能な咲花のハートを精製できる";
const showExchangeDetail = (name, itemDescription) => {
  exchangeSelection.selectData = { name, itemDescription };
  exchangeItemInfo.show();
  exchangeField.updateText();
  return ns.getMeta(exchangeField).rendered;
};
assert.equal(showExchangeDetail("咲花のプチ・ハート", smallHeartDetail).output, "集齐后可精炼成「咲花之心」，用于解锁好感度·咲。");
assert.equal(exchangeField.text, smallHeartDetail);
assert.equal(ns.getMeta(exchangeField).rendered.local, true);
assert.equal(showExchangeDetail("未収録の道具", smallHeartDetail).output, exchangeField.text);
assert.equal(ns.getMeta(exchangeField).rendered.local, false);
const sharedGiftDetail = "花騎士にプレゼントすると好感度・咲が解放できます。";
const unknownExchangeDetail = showExchangeDetail("未収録の道具", sharedGiftDetail);
assert.equal(unknownExchangeDetail.output, exchangeField.text);
assert.equal(unknownExchangeDetail.local, false);
assert.equal(showExchangeDetail("咲花のハート", sharedGiftDetail).output, "赠送给花骑士即可解锁好感度·咲。");
assert.equal(ns.getMeta(exchangeField).scope.translate(sharedGiftDetail.replace("好感度", "好感\n度")), "赠送给花骑士即可解锁好感度·咲。");
for (const layout of ["knight_right_equipinfo", "knight_right_equipsale", "knight_right_equipsynthesis"]) {
  const experience = new GuardedLayout(layout).getText("NextLevelExp");
  for (const [source, localized] of [["あと2","还差 2 经验"],["あと1,024","还差 1,024 经验"],["-----","-----"]]) {
    experience.text = source;
    assert.equal(experience.updateText(), localized);
  }
}
assert.equal(ns.api.transform("あと2"), "あと2");
for(const [layout,[name,bounds]] of Object.entries(guardedSlots)) {
  const field=new GuardedLayout(layout).getText(name);
  assert.deepEqual(Array.from(ns.getMeta(field).bounds),bounds);
  field.text="無効化";
  guardedWrap.calcWordWrap(field);
  assert.equal(field.text,"無効化");
  field.text="未収録の日本語";
  guardedWrap.calcWordWrap(field);
  assert.match(field.text,/\n原版分行$/u);
}
const detailWindow=new GuardedDetail("knight_detail_ref_window");
detailWindow.description={multiStyleText:new MultiStyleText(sharedAbility,{default:textStyle()})};
detailWindow.getText("DetailWindowText");
guardedWrap.calcWordWrap(detailWindow.description.multiStyleText);
assert.equal(ns.getMeta(detailWindow.description.multiStyleText).richWrapWidth,496);
const assignedRich=new MultiStyleText(sharedAbility,{default:textStyle()});
detailWindow.detailText={multiStyleText:assignedRich};
assert.equal(ns.getMeta(assignedRich).richWrapWidth,496);
for (const get of [
  text=>Object.assign(new NewsParam(),{textSubB:text}).createBase(),
  text=>Object.assign(new PresentParam(),{textSubA:text}).create(),
  text=>new RaceLayer().createTipsterIconMouseOverPopupExplanationText(text),
]) {
  assert.equal(get("無効化").text,"無効化");
  assert.match(get("未収録の日本語").text,/\n原版分行$/u);
}
{
  const savedMode = ns.state.gachaTextMode;
  const savedGame = ns.state.gachaScopeGame;
  const savedGetCharacterProfile = ns.api.getCharacterProfile;
  const insufficient = "華霊石が不足しています\n華霊石購入へ移動しますか？";
  const field = (text, x = 0) => ({ text, x, style: { wordWrapWidth: 800, lineHeight: 26 } });
  class GachaPage { static _selectTabOrderNum = 0; }
  class Lineup {}
  class PickupLineup {}
  class FilterDialog {}
  class GachaProduction {
    constructor(character) { this.sceneDialogGachaRetry = { currentCharacterDatas: [character] }; }
  }
  class YesNo {
    constructor(message) { this._message = message; }
    onLayouterComplete() { this.confirmText = field(this._message); }
  }
  class DrawConfirmation {
    _title = "期間限定ガチャ 12";
    fields = {
      message: field(this._title + "を引きますか？"),
      sum_item: field("華霊石所持数", 360),
      pay_item: field("華霊石(有償)"),
      free_item: field("華霊石(無償)"),
      warning_message: field("※華霊石(無償)から優先して消費されます\n※ガチャの結果を確定した際に、華霊石が消費されます"),
      sum_stone_before: field("5500", 535),
      sum_stone_after: field("500", 700),
    };
    _layouter = { getText: id => this.fields[id] };
    onLayouterComplete() {}
  }
  const draw = new DrawConfirmation();
  const stack = { _sceneList: [new GachaPage(), draw], _nowSceneIndex: 1 };
  const gachaGame = {
    scenes: { SceneGacha: GachaPage, SceneGachaProduction: GachaProduction,
      SceneGachaLineup: Lineup, SceneGachaAnyPickupLineup: PickupLineup, SceneDialogBase: FilterDialog,
      sceneDialogYesNoClose: YesNo, SceneDialogGachaConfirm: DrawConfirmation },
    scenedata: { SceneGacha: { tabOrderNum: { seed: 1, ticket: 2 },
      Gacha: { instance: { isPaymentGacha: master => master.paid } } } },
    consts: { components: { dialog_gacha_confirm: Object.fromEntries(Object.keys(draw.fields).map(key => [key, key])) } },
    TEXT: { DIALOG_GACHA_STONE_MISSING_GOTO_STONE_PAYMENT: insufficient },
  };
  ns.api.installGachaScope(gachaGame, { getSharedInstance: () => stack });
  ns.api.installConfirmationTextBounds(gachaGame);
  try {
    const page = stack._sceneList[0];
    page._nowLayer = {};
    for (const Type of [Lineup, PickupLineup]) {
      for (const masterGachaData of [{ tabOrderNum: 0 }, { tabOrderNum: 1, displayEndDate: "2026/12/31" },
        { tabOrderNum: 2, isGachaTypeStepup: () => true }, { tabOrderNum: 2, paid: true }, { tabOrderNum: 2 }]) {
        GachaPage._selectTabOrderNum = masterGachaData.tabOrderNum;
        page._gachaData = { masterGachaData };
        const roster = new Type();
        roster._nowLayer = {};
        roster._gachaData = { masterGachaData };
        stack._sceneList = [page, roster, new FilterDialog()];
        stack._nowSceneIndex = 2;
        const protectedPage = !masterGachaData.tabOrderNum || masterGachaData.displayEndDate ||
          masterGachaData.isGachaTypeStepup || masterGachaData.paid;
        assert.equal(ns.state.gachaTextMode({ parent: page._nowLayer }), protectedPage ? "original" : "local");
        assert.equal(ns.state.gachaTextMode({ parent: roster._nowLayer }), "local");
        assert.equal(ns.state.gachaTextMode(), "local");
      }
    }
    assert.equal(ns.api.transform("フィルター"), "筛选");
    assert.equal(ns.api.transform("ステータスはレベルMAX時です"), "显示满级时的能力值");
    const sidebarCases = [
      ["所属国家：ブロッサムヒル", "所属国家：茂盛之丘"], ["タイプ：攻撃", "类型：攻击"],
      ["品種：ミカン科", "品种：芸香科"], ["戦闘スキル：単体", "战斗技能：单体"],
      ["所属国家：ベルガモットバレー", "所属国家：香柠檬谷"], ["タイプ：回復", "类型：恢复"],
      ["品種：ヒガンバナ科", "品种：石蒜科"], ["戦闘スキル：全体", "战斗技能：全体"],
      ["品種：未登録テスト科", "品种：未登録テスト科"],
    ];
    class SidebarMaster {
      getInformationDispList() {
        return sidebarCases.map(([source]) => Object.assign(new PixiText(source), { width: 180, x: 0 }));
      }
    }
    ns.api.installWrapBounds({ masterdata: { MasterCharacterData: SidebarMaster } });
    const sidebar = new SidebarMaster();
    for (const sceneIndex of [2, -1]) {
      stack._nowSceneIndex = sceneIndex;
      sidebar.getInformationDispList(280).forEach((row, index) => {
        assert.equal(row.updateText(), sidebarCases[index][1]);
        assert.equal(row.text, sidebarCases[index][0]);
        assert.equal(row.x, 50);
        assert.deepEqual(Array.from(ns.getMeta(row).scope.bounds), [280, 35, true]);
      });
    }
    assert.equal(ns.api.transform("タイプ：回復"), "タイプ：回復");
    GachaPage._selectTabOrderNum = 0;
    stack._nowSceneIndex = 0;
    assert.equal(sidebar.getInformationDispList(280)[1].updateText(), "タイプ：攻撃");
    assert.equal(ns.api.transform("タイプ：攻撃"), "タイプ：攻撃");
    stack._sceneList = [page, draw];
    stack._nowSceneIndex = 1;
    draw.onLayouterComplete();
    const translate = field => ns.getMeta(field).scope.translate(field.text);
    assert.equal(ns.state.gachaTextMode(), "original");
    assert.equal(ns.state.gachaTextMode(draw.fields.message), "local");
    assert.equal(translate(draw.fields.message), "要抽取期間限定ガチャ 12吗？");
    assert.equal(translate(draw.fields.sum_item), "华灵石持有量");
    assert.equal(translate(draw.fields.pay_item), "华灵石(付费)");
    assert.equal(translate(draw.fields.free_item), "华灵石(免费)");
    assert.equal(translate(draw.fields.warning_message),
      "※优先消耗免费华灵石\n※确认扭蛋结果后，将消耗华灵石");
    assert.deepEqual(Array.from(ns.getMeta(draw.fields.sum_item).scope.bounds), [175, 26, true]);
    assert.equal(ns.state.gachaTextMode(draw.fields.sum_stone_after), "original");
    assert.equal(draw.fields.sum_stone_after.text, "500");
    const shortage = new YesNo(insufficient);
    shortage.onLayouterComplete();
    assert.equal(ns.state.gachaTextMode(shortage.confirmText), "local");
    assert.equal(translate(shortage.confirmText), "华灵石不足\n要前往华灵石购买页面吗？");
    const unrelated = new YesNo("別の確認");
    unrelated.onLayouterComplete();
    assert.equal(ns.state.gachaTextMode(unrelated.confirmText), "original");
    assert.equal(ns.getMeta(unrelated.confirmText).scope, undefined);

    const stella = { Rarity: 6, Fullname: "ステラ" };
    const unknownVariant = { Rarity: 5, Fullname: "ステラ(未収録)" };
    const profile = ns.state.catalog.characters.find(character => character.names?.includes(stella.Fullname));
    ns.api.getCharacterProfile = character => character === stella ? profile : undefined;
    for (const [character, name] of [[stella, "百可花"], [unknownVariant, unknownVariant.Fullname]]) {
      const dialog = new YesNo(`★${character.Rarity} ${character.Fullname} でガチャ結果を確定させますか?`);
      dialog.onLayouterComplete();
      assert.equal(ns.state.gachaTextMode(dialog.confirmText), "original");
      assert.equal(ns.getMeta(dialog.confirmText).scope, undefined);
      dialog._closeDialogInstance = new GachaProduction(character);
      dialog.onLayouterComplete();
      assert.equal(ns.state.gachaTextMode(dialog.confirmText), "local");
      assert.equal(translate(dialog.confirmText), `要以 ★${character.Rarity} ${name} 确认扭蛋结果吗?`);
      assert.deepEqual(Array.from(ns.getMeta(dialog.confirmText).scope.bounds), [800, 26, true]);
    }
  } finally {
    ns.api.getCharacterProfile = savedGetCharacterProfile;
    ns.state.gachaTextMode = savedMode;
    ns.state.gachaScopeGame = savedGame;
  }
}

const prevGachaMode=ns.state.gachaTextMode;
ns.state.gachaTextMode=()=> "local";
assert.equal(new GachaSide().setCharacterAbilityDescriptionText("無効化").text,"無効化");
ns.state.gachaTextMode=()=> "original";
assert.match(new GachaSide().setCharacterAbilityDescriptionText("無効化").text,/\n原版分行$/u);
ns.state.gachaTextMode=prevGachaMode;

const hardcoded = [["進行状況 {0}/{1}","进度 {0}/{1}"],["この宝箱で獲得できる目玉報酬をすべて獲得しました。\n次の宝箱に移動してガチャを引きますか？\nラインナップ {0} → {1}","已获得本宝箱的全部重点奖励。\n要前往下一个宝箱继续抽取吗？\n奖池 {0} → {1}"],["この宝箱で獲得できる報酬をすべて獲得しました。\n次の宝箱に移動してガチャを引きますか？\nラインナップ {0} → {1}","已获得本宝箱的全部奖励。\n要前往下一个宝箱继续抽取吗？\n奖池 {0} → {1}"],["やり直し：{0} {1}","重做：{0} {1}"],["取り消し：{0} {1}","撤销：{0} {1}"],["操作：{0} {1}","操作：{0} {1}"]];
for (const [original,translated] of hardcoded) {
  const args=["固有名 {2}$&","無効化"];
  const expected=translated.replace(/\{(\d+)\}/gu,(_,i)=>args[i]);
  const output=StringUtil.substitute(original,...args);
  assert.equal(output,expected);
  assert(ns.api.isTemplateOutput(output));
}
const farmRed="<font color='#ff0000'>", farmClose="</font>", naeRed="<font color='0xFF0000'>";
const farmConfirm = [
  ["ブースト残り時間："+farmRed+"2時間 30分"+farmClose+"\nこのブーストを取り消し、残り時間を0にしますか?　\n\n"+
    farmRed+" ※使用した未収録加速券は返却されません"+farmClose,"剩余加速时间："],
  ["未収録収穫券"+farmRed+"12"+farmClose+"を消費して、すぐにアイテムを獲得しますか？","立即获得道具"],
  ["未収録収穫券所持数　25 ->"+farmRed+" 13"+farmClose,"持有量 25"],
  [farmRed+" ※農精プラウ(ラッキー)配置時のみ、無限アイテムからレアアイテムが獲得できます"+farmClose+"\n"+
    farmRed+" ※未収録収穫券を使用した際、収穫可能時間がリセットされます"+farmClose,"农精普劳（幸运）"],
  ["ナーエにゴールドを"+naeRed+"100"+farmClose+"与えますか？\n\nゴールド 所持数 700 -> "+naeRed+"600"+farmClose,"金币持有量"],
];
for (const [source,phrase] of farmConfirm) {
  const output=ns.api.translateRichSource(source);
  assert(output.includes(phrase),output);
  assert(ns.api.sameTags(source,output));
  assert.equal(ns.api.numbers(source),ns.api.numbers(output));
}
assert(ns.api.translateRichSource(farmConfirm[1][0]).includes("未収録収穫券"));
const phase3GachaMode=ns.state.gachaTextMode;
ns.state.gachaTextMode=()=>"original";
assert.equal(ns.api.translateRichSource(farmConfirm[1][0]),farmConfirm[1][0]);
assert.equal(StringUtil.substitute(hardcoded[0][0],2,3),"進行状況 2/3");
ns.state.gachaTextMode=phase3GachaMode;

function confirmationLabel(source) {
  const converted=StringUtil.convertHtml(source,textStyle());
  const label=new MultiStyleText(converted.text,converted.styles);
  label.anchor={x:0,y:0};
  return label;
}
const longConfirmation="<font color='red'>"+"测试确认区域的长中文文本".repeat(20)+"</font>";
assert(ns.api.fitConfirmationText(confirmationLabel(farmConfirm[1][0]),[842,30],farmConfirm[1][0]));
const bigConfirmation=confirmationLabel(longConfirmation);
bigConfirmation.textStyles.default.fontFamily=ns.api.chineseFont;
assert(ns.api.fitConfirmationText(bigConfirmation,[200,45],longConfirmation));
assert(bigConfirmation.width<=200 && bigConfirmation.height<=45);
assert(bigConfirmation.scale.x<1);
bigConfirmation.text="短文";
ns.api.fitConfirmationText(bigConfirmation,[200,45],longConfirmation);
assert.equal(bigConfirmation.scale.x,1);

class CommonDialogFixture {
  constructor() {
    this._message="預覽";
    this._layouter={getContainer:()=>({x:10,y:20,width:250,height:114})};
    this._messageText=Object.assign(new PixiText("預覽"),{parent:{},anchor:{x:0,y:0},y:39});
  }
  setMessageText(source) {
    this._message=source;
    if (this._messageText.textStyles) {
      const converted=StringUtil.convertHtml(source,this._messageText.style);
      this._messageText.text=converted.text;
      this._messageText.styles=converted.styles;
    } else {
      this._messageText.text=source;
    }
  }
}
class DirectHarvestFixture {
  settingText(source,style,host,label) {
    const converted=StringUtil.convertHtml(source,style);
    label.text=converted.text;
    label.styles=converted.styles;
    host.children=[label];
  }
}
const fixtureTextField={AutoReplaceMultiStyleText:(field,source)=>Object.assign(confirmationLabel(source),{y:field.y})};
ns.api.installConfirmationTextBounds({scenes:{SceneDialogCommon:CommonDialogFixture,
  SceneDialogEventAbandonedDirectHarvest:DirectHarvestFixture},ui:{parts:{TextField:fixtureTextField}},
  util:{StringUtil},consts:{components:{dialog_event_abandoned_direct_harvest:{Text3:"Text3",Text4:"Text4"}}}});
const commonConfirm=new CommonDialogFixture();
commonConfirm.setMessageText(farmConfirm[0][0]);
assert(commonConfirm._messageText instanceof MultiStyleText);
assert(commonConfirm._messageText.width<=250 && commonConfirm._messageText.height<=114);
assert.equal(Math.round(commonConfirm._messageText.x+commonConfirm._messageText.width/2),135);
assert.equal(commonConfirm._messageText.y,39);
const harvestSlot={style:{wordWrapWidth:130},name:"Text4"};
const harvestText=confirmationLabel(farmConfirm[3][0]);
new DirectHarvestFixture().settingText(farmConfirm[3][0],textStyle(),harvestSlot,harvestText);
assert(harvestText.width<=130 && harvestText.height<=40);
assert.equal(Math.round(harvestText.x+harvestText.width/2),65);

class FairyLabel {
  constructor(font) {
    this.font=font;
    this.fontSize=18;
    this.$widthAutoSize=true;
    this.$style={
      fontFamily:font,
      toFontString() { return '18px "'+this.fontFamily.replaceAll('"',"")+'"'; },
      clone() { return {...this}; },
    };
    this.$textField={style:{lineHeight:0,textBaseline:"alphabetic",strokeThickness:2}};
  }
  applyStyle() { this.$textField.style.fontFamily=this.font; }
  renderNow() {
    this.applyStyle();
    const style=this.$textField.style;
    if (this.font==="migmix1M") {
      style.lineHeight=this.fontSize+4+style.strokeThickness;
      style.textBaseline="middle";
    }
    this.minHeight=style.lineHeight;
    this.measuredFont=context.PIXI.TextMetrics.measureFont(this.$style.toFontString());
    this.$textWidth=this.$widthAutoSize?100:90;
  }
}
ns.api.installFairyTextMetrics(FairyLabel);
for (const sourceFont of ["Noto Sans SC",ns.api.chineseFont,"migmix1M"]) {
  const label=new FairyLabel(sourceFont);
  label.renderNow();
  assert.equal(label.minHeight,24);
  assert.equal(label.$textField.style.textBaseline,"middle");
  assert.equal(label.$textWidth,100);
  assert.equal(label.measuredFont,'18px "migmix1M"');
}
assert.equal(context.PIXI.TextMetrics.measureFont('18px "Noto Sans SC"'),'18px "Noto Sans SC"');
const plainFairy=new FairyLabel("GameFont");
plainFairy.renderNow();
assert.equal(plainFairy.minHeight,0);
assert.equal(plainFairy.$textField.style.textBaseline,"alphabetic");


// The game consumes the Japanese source for layout even after substitution.
{
  const text = {
    EXCHANGE_MESSAGE_CONFIRM2: "<FONT SIZE=\"20\">　<br /></FONT><TEXTFORMAT LEFTMARGIN=\"5\" RIGHTMARGIN=\"5\" LEADING=\"-2\" EMBEDFONTS=\"0\"><P ALIGN=\"CENTER\"><FONT SIZE=\"20\" LETTERSPACING=\"0\" KERNING=\"0\" EMBEDFONTS=\"0\">{0}を{1}消費して<br>{2}を {3} 交換しますか？<br><br><br><br>{4}所持数 {5} -> {6}</P></TEXTFORMAT>",
    EXCHANGE_MESSAGE_CONFIRM_CHARGE_MONEY: "<FONT SIZE=\"18\">　<br /></FONT><TEXTFORMAT LEFTMARGIN=\"5\" RIGHTMARGIN=\"5\" LEADING=\"-2\" EMBEDFONTS=\"0\"><P ALIGN=\"CENTER\"><FONT SIZE=\"18\" LETTERSPACING=\"0\" KERNING=\"0\" EMBEDFONTS=\"0\">{0}を{1}消費して<br>{2}を {3} 交換しますか？<br><br><br><br><br><br>{4}所持数 {5} -> {6}</P></TEXTFORMAT>",
    EXCHANGE_MESSAGE_EXCHANGE_COMPLETE2: "<FONT SIZE=\"20\">　<br /></FONT><TEXTFORMAT LEFTMARGIN=\"5\" RIGHTMARGIN=\"5\" LEADING=\"4\" EMBEDFONTS=\"0\"><FONT SIZE=\"20\" LETTERSPACING=\"0\" KERNING=\"0\" EMBEDFONTS=\"0\">{0}を{1}交換しました<br>プレゼントボックスよりお受け取りください</P></TEXTFORMAT>",
  };
  const util = { substitute: (source, ...args) => source.replace(/\{(\d+)\}/gu, (_, i) => args[i]) };
  ns.api.installRichItemMessages(util, text);
  const count = n => red + n + "</font>";
  for (const [jp, cn] of [
    ["スタミナ50%回復蜜×4", "体力 50% 回复蜜×4"],
    ["かちかちの毛玉×200", "坚硬的毛球×200"],
    ["誓いを貴方と", "与你立誓"],
    ["ヒャクニチソウ(不在の友を思う水着)", "百日菊(思念远友的泳装)"],
    ["未登録を含む商品×27", "未登録を含む商品×27"],
  ]) {
    for (const template of [text.EXCHANGE_MESSAGE_CONFIRM2, " " + text.EXCHANGE_MESSAGE_CONFIRM_CHARGE_MONEY.replace("<br />", "")]) {
      const native = util.substitute(template, "華霊石", count(200), jp, count(2), "華霊石", "300", count(100));
      assert.ok(native.includes(jp + "を "));
      const out = ns.api.translateRichSource(native.replace("<br />", ""));
      assert.ok(out.includes("兑换" + cn + " " + count(2) + " 吗？"), out);
      assert.ok(out.includes("持有量 300 → " + count(100)));
      assert.ok(ns.api.sameTags(native.replace("<br />", ""), out));
    }
    const finish = util.substitute(text.EXCHANGE_MESSAGE_EXCHANGE_COMPLETE2, jp, count(2));
    assert.ok(ns.api.translateRichSource(finish).includes("已兑换" + cn + " " + count(2)));
  }
}

// A dialog must still render from its argument slots without the old HTML patterns.
{
  const rules = catalog.ui.compiledItemRichPatterns;
  const text = { GIFT_REFINE_COMPLETE_DIALOG_MESSAGE: "<FONT SIZE=\"20\">　<br /></FONT><TEXTFORMAT LEFTMARGIN=\"5\" RIGHTMARGIN=\"5\" LEADING=\"4\" EMBEDFONTS=\"0\"><FONT SIZE=\"20\" LETTERSPACING=\"0\" KERNING=\"0\" EMBEDFONTS=\"0\">{0}を {1} 精製しました</P></TEXTFORMAT>" };
  const util = { substitute: (source, ...args) => source.replace(/\{(\d+)\}/gu, (_, i) => args[i]) };
  try {
    catalog.ui.compiledItemRichPatterns = [];
    ns.api.installRichItemMessages(util, text);
    const native = util.substitute(text.GIFT_REFINE_COMPLETE_DIALOG_MESSAGE, "誓いを貴方と", "3");
    assert.ok(native.includes("誓いを貴方とを 3 精製しました"));
    assert.ok(ns.api.translateRichItemMessage(native).includes("已精炼与你立誓 3个"));
  } finally {
    catalog.ui.compiledItemRichPatterns = rules;
  }
}

const swanFixture = {
  EVENT_PAGE_CONFIRM_SWAN_BOAT_RACE_REWARD_COMPLETE: "おめでとうございます！\nBETしたスワンボートが当たりました\n『{0}』を獲得しました！\n獲得した『{1}』を\nアイテムに交換しましょう！",
  EVENT_PAGE_CONFIRM_SWAN_BOAT_RACE_BETTOTAL_REWARD: "<TEXTFORMAT LEFTMARGIN=\"5\" RIGHTMARGIN=\"5\" LEADING=\"-2\" ><P ALIGN=\"LEFT\"><FONT SIZE=\"11\"><font color='#ffffff'></font>合計<font color='#12e5e8'> {0} </font>BETで<br><font color='#fbd817'> {1} </font><font color='#ffffff'>をGET</font><br></P></TEXTFORMAT>",
  EVENT_PAGE_CONFIRM_SWAN_BOAT_RACE_TOTALBET_REWARD_MESSAGE: "おめでとうございます！\n本日のレースに対する合計BETが\n参加賞に到達しましたので\n下記のアイテムをお送りいたしました。\nプレゼントボックスをご確認ください",
  EVENT_PAGE_CONFIRM_SWAN_BOAT_RACE_NO_BET: "締め切り時間が終了しています\nBETすることができませんでした",
};
const swanUtil = { substitute: StringUtil.substitute };
ns.api.installTextTemplates({ TEXT: swanFixture, util: { StringUtil: swanUtil } });
const swanName = "未收录的纪念奖牌";
const swanWin = swanUtil.substitute(swanFixture.EVENT_PAGE_CONFIRM_SWAN_BOAT_RACE_REWARD_COMPLETE, swanName + "×12", swanName);
assert.equal(swanWin, "恭喜！\n你投注的天鹅艇赢了。\n获得了『{0}』！\n快用获得的『{1}』\n兑换道具吧！".replace("{0}", swanName + "×12").replace("{1}", swanName));
const swanTotal = swanUtil.substitute(swanFixture.EVENT_PAGE_CONFIRM_SWAN_BOAT_RACE_BETTOTAL_REWARD, "120", swanName);
const swanSource = "<TEXTFORMAT LEFTMARGIN=\"5\" RIGHTMARGIN=\"5\" LEADING=\"-2\" ><P ALIGN=\"LEFT\"><FONT SIZE=\"11\"><font color='#ffffff'></font>合計<font color='#12e5e8'> {0} </font>BETで<br><font color='#fbd817'> {1} </font><font color='#ffffff'>をGET</font><br></P></TEXTFORMAT>".replace("{0}", "120").replace("{1}", swanName);
assert.match(swanTotal, /累计投注.*120.*可获得.*未收录的纪念奖牌/u);
assert(ns.api.sameTags(swanTotal, swanSource));
assert.equal(ns.api.numbers(swanTotal), ns.api.numbers(swanSource));
assert.equal(swanUtil.substitute(swanFixture.EVENT_PAGE_CONFIRM_SWAN_BOAT_RACE_TOTALBET_REWARD_MESSAGE), "恭喜！\n今天的累计投注已达到参与奖门槛。\n下列道具已发放，\n请到礼物箱查收。");
assert.equal(swanUtil.substitute(swanFixture.EVENT_PAGE_CONFIRM_SWAN_BOAT_RACE_NO_BET), "投注时间已截止，\n本次未能投注。");

class PlayLogFixture {
  logTextWindow = { style: {}, text: "" };
  AddPlayLog(line) { this.logTextWindow.text += line + "\n"; }
}
ns.api.installPlayLog({ scenedata: { SceneStage: { PlayLogWindow: PlayLogFixture } } });
const playLog = new PlayLogFixture();
playLog.AddPlayLog("討伐開始！");
playLog.AddPlayLog("キャノンパネルで敵2体を砲撃！");
playLog.AddPlayLog("未収録ログ");
assert.equal(playLog.logTextWindow.text, "討伐開始！\nキャノンパネルで敵2体を砲撃！\n未収録ログ\n");
assert.equal(ns.getMeta(playLog.logTextWindow).scope.translate(playLog.logTextWindow.text),
  "讨伐开始！\n炮击格击中了2名敌人！\n未収録ログ\n");

for (const [verb, limit, expected] of [
  ["ブースト", "最大", "加速"],
  ["ブーストの延長", "合計最大", "延长加速"],
]) {
  const source = "ブーストアイテム" + farmRed + "3" + farmClose + "を消費して、" + verb + "を2時間行いますか？\n" +
    "ブーストアイテム所持数 20 -> " + farmRed + "17" + farmClose + "\n" + limit + "24時間まで";
  const output = ns.api.translateRichSource(source);
  assert(output.includes("要消耗加速道具 "), output);
  assert(output.includes(expected + " 2 小时吗？"), output);
  assert(ns.api.sameTags(source, output));
  assert.equal(ns.api.numbers(source), ns.api.numbers(output));
}
const harvestWithKnownItem = "無限アイテム" + farmRed + "12" + farmClose + "を消費して、すぐにアイテムを獲得しますか？";
assert.match(ns.api.translateRichSource(harvestWithKnownItem), /^要消耗无限道具 /u);

const enchantSource = "{0} -> <font color='#ff0000'>{1}</font>";
const enchantBeforeAfter = StringUtil.substitute(enchantSource, "12,345", "12,300");
assert.equal(enchantBeforeAfter, "12,345 → <font color='#ff0000'>12,300</font>");
assert(ns.api.sameTags(enchantBeforeAfter, enchantSource));
assert(ns.api.isTemplateOutput(enchantBeforeAfter));
assert.equal(StringUtil.substitute("{0}", "12,345"), "12,345");


{
class StatusEffectRow {
  createHtmlText(source) { return StringUtil.convertHtml(source, {fontFamily:"migmix1M"}); }
}
class StatusEffectDetails {
  onLayouterComplete() {
    this.rendered=StringUtil.convertHtml(this.message, {fontFamily:"migmix1M"});
  }
}
class KnightEffectRow {
  createHtmlText(source) { return StringUtil.convertHtml(source, {fontFamily:"migmix1M"}); }
}
ns.api.installBattleText({scenedata:{SceneKnight:{KnightStatusEffectPopUpItem:KnightEffectRow},SceneBattle:{StatusEffectDialogItem:StatusEffectRow,StatusEffectDetailDialog:StatusEffectDetails}}});
const row=new StatusEffectRow(), detail=new StatusEffectDetails();
assert.match(row.createHtmlText("<font color='#FF5050'>害虫毒</font>").text, /害虫毒/u);
assert.match(row.createHtmlText("<font color='#FF5050'>毒</font>").text, /中毒/u);
assert.equal(row.createHtmlText("残りターン 12").text,"剩余回合 12");
const triggerSource="<font color='#e3e4e3'><font color='#00B0F0'>枷の綻び</font>：デーツがスキルを発動した際、デーツは【枷の綻び】を獲得する</font>";
const trigger=row.createHtmlText(triggerSource);
assert.match(trigger.text,/枷锁裂痕.*椰枣发动技能/u);
assert.equal(trigger.styles.default.fontFamily,ns.api.chineseFont);
const knightEffect = new KnightEffectRow();
for (const [source, expected] of Object.entries(ns.state.catalog.ui.scopedEntries.battleStatusTrigger)) {
  const color = source.startsWith("【魅了】") ? "#FF5050" : "#00B0F0";
  const html = "<font color='#e3e4e3'>" + source.replace(/^【(.*?)】/u, "<font color='" + color + "'>$1</font>") + "</font>";
  const rendered = knightEffect.createHtmlText(html).text.replace(/<[^>]*>/gu, "");
  assert.equal(rendered, expected.replace(/^【(.*?)】/u, "$1"));
  assert.doesNotMatch(rendered, /[ぁ-ヿ]/u);
}
for (const [jp, zh] of [["攻撃","攻击"],["回復","回复"],["守護","守护"]]) {
  assert.ok(row.createHtmlText("<font color='#00B0F0'>愛のギフト：" + jp + "</font>").text.includes("爱的礼物：" + zh));
}
const statusSource="<font color='#FF5050'>毒</font>";
assert(!StringUtil.convertHtml(statusSource,{}).text.includes("中毒"));
const statusDetailCatalog=ns.state.catalog.ui.scopedEntries.battleStatusDetail;
for (const [template,expected] of Object.entries(statusDetailCatalog)) {
  const owner="<font color='#FFC000'>未収録カナ 7</font>";
  const render = (text,caster,stack) => text.replaceAll("|","<br>").replaceAll("{maxStack}","11")
    .replaceAll("{nowStack}",stack).replaceAll("{cName}",caster);
  for (const [actualStack, outputStack, actualCaster, outputCaster] of [
    ["3","3","付与者："+owner,"施加者："+owner],
    ["スタック数","层数","",""],
  ]) {
    detail.message=render(template,actualCaster,actualStack);
    detail.onLayouterComplete();
    assert.deepEqual(detail.rendered,
      (() => {
        const style={fontFamily:"migmix1M"};
        const prior=ns.state.battleRich;
        ns.state.battleRich={translate:() => render(expected,outputCaster,outputStack)};
        try { return StringUtil.convertHtml(detail.message,style); }
        finally { ns.state.battleRich=prior; }
      })());
    assert.equal(detail.rendered.styles.default.fontFamily,ns.api.chineseFont);
    assert.equal(ns.state.battleRich,undefined);
  }
}
ns.state.gachaTextMode=()=>"original";
assert(!row.createHtmlText(statusSource).text.includes("中毒"));
ns.state.gachaTextMode=gachaMode;
}


{
  class BattleStatRow {
    addAbilityText(_target, _id, _isBuff, _icon, label, prefix, suffix, _calc, attribute) {
      return StringUtil.convertHtml("   <font color='#00B0F0'>"+attribute+"</font>"+label+
        "<font color='#00B0F0'>"+prefix+"12.5"+suffix+"</font>", {fontFamily:"migmix1M"});
    }
  }
  class StageAbilityList {
    onLayouterComplete() { this._texts=[{style:{wordWrapWidth:248}}]; }
  }
  ns.api.installBattleText({scenedata:{SceneBattle:{StatusBattleDialogItem:BattleStatRow}}, scenes:{SceneDialogAbilityList:StageAbilityList}});
  const record=new BattleStatRow().addAbilityText({},1,true,2,"HP50%以上の敵へのダメージ","+","% (付与属性を含まない)",null,"斬属性");
  assert.match(record.text,/斩属性.*对 HP 50% 及以上的敌人造成的伤害.*12\.5%（不含赋予属性）/u);
  assert.equal(record.styles.default.fontFamily,ns.api.chineseFont);
  assert(record.text.startsWith("<battleIndent>   </battleIndent>"));
  assert.equal(record.styles.battleIndent.fontFamily,"migmix1M");
  assert.equal(record.styles.style_0.fill,"#00B0F0");
  const unmatched=new BattleStatRow().addAbilityText({},1,true,2,"未知のボス特性", "", "",null,"");
  assert.match(unmatched.text,/未知のボス特性/u);
  const scene=new StageAbilityList();
  scene.onLayouterComplete();
  const abilityScope=ns.getMeta(scene._texts[0]).scope;
  assert.deepEqual(Array.from(abilityScope.bounds),[248,74]);
  assert.equal(abilityScope.translate("※弱点以外ダメージダウン"),"※非弱点属性伤害降低");
  assert.equal(abilityScope.translate("※攻撃を回避"), "※回避攻击");
}


assert.equal(ns.api.transform("討伐をあきらめてダンジョン選択画面に戻りますか？\nスタミナは消費しませんが\n報酬を獲得することもできません\n\n※オート出撃は中断されます"),"要放弃讨伐并返回副本选择界面吗？\n本次不消耗体力，也无法获得奖励。\n\n※自动出击将中断。");
assert.equal(ns.api.transform("全隊退却で、討伐をあきらめてダンジョン選択画面にもどります。\nスタミナは消費しませんが、報酬を獲得することもできません。\n\n単体退却で、現在戦闘中の部隊のみ退却し、次の部隊で討伐を継続します。"),"全队撤退会结束讨伐并返回副本选择页。\n此次不消耗体力，也无法获得奖励。\n\n单队撤退只撤回当前队伍，下一队将继续讨伐。");
{
  const fields={
    BonusStageMessage:{text:"",style:{wordWrapWidth:324}},
    RaidBossMessage:{text:"",style:{wordWrapWidth:267}},
    UserStaminaNum:{text:"",style:{wordWrapWidth:73}},
    UsedStaminaNum:{text:"",style:{wordWrapWidth:79}},
  };
  class AutoResult {
    _layouter={getText:name=>fields[name]};
    setMessage() {
      fields.BonusStageMessage.text="ボーナスステージ出現中！";
      fields.RaidBossMessage.text="レイドボス";
      fields.UserStaminaNum.text="123";
      fields.UsedStaminaNum.text="117";
    }
  }
  const names=Object.fromEntries(Object.keys(fields).map(key=>[key,key]));
  ns.api.installBattleText({scenes:{SceneDialogAutoStartResult:AutoResult}, consts:{components:{dialog_auto_start_result:names}}});
  new AutoResult().setMessage();
  assert.equal(ns.getMeta(fields.BonusStageMessage).scope.translate(fields.BonusStageMessage.text),"奖励关卡出现中！");
  assert.equal(ns.getMeta(fields.RaidBossMessage).scope.translate(fields.RaidBossMessage.text),"突袭首领");
  assert.equal(ns.getMeta(fields.UserStaminaNum).scope,undefined);
  assert.deepEqual([fields.UserStaminaNum.text,fields.UsedStaminaNum.text],["123","117"]);
}


{
  class BossStatus {
    clickStatusButton() {
      const heading = new PixiText("  未収録ボス 12 [ボス] HP:37.50%");
      heading.pivot = {x:3,y:0};
      this._dialogItem={children:[heading]};
    }
  }
  ns.api.installBattleText({scenedata:{SceneBattle:{StatusBattleDialog:BossStatus}}});
  const pane=new BossStatus();
  pane.clickStatusButton();
  const heading=pane._dialogItem.children[0];
  assert.equal(ns.getMeta(heading).scope.translate(heading.text),"  未収録ボス 12 [首领] HP:37.50%");
  const originalMetrics = context.PIXI.TextMetrics;
  context.PIXI.TextMetrics = {measureText: (text, style) =>
    ({maxLineWidth:text.length * (style.fontFamily === ns.api.chineseFont ? 4 : 8)})};
  try {
    heading.updateText();
    assert.equal(heading.pivot.x,-5);
    heading.updateText();
    assert.equal(heading.pivot.x,-5);
    ns.state.gachaTextMode=()=>"original";
    heading.updateText();
    assert.equal(heading.pivot.x,3);
  } finally {
    context.PIXI.TextMetrics = originalMetrics;
    ns.state.gachaTextMode = gachaMode;
  }
}

{
  class Enemy {
    constructor(name) { this.parameter = {BossName:name}; }
    GetName() { return this.parameter.BossName; }
  }
  const ally = (name, value) => ({ GetName: () => name, parameter: { Master: { MasterCharacterID: {value} } } });
  const targets = [
    ally("ジュズダマ",103501), ally("ヒャクニチソウ",100841), ally("ヒャクニチソウ",100842),
    ally("スターグラス",120047), ally("カカリア",999999), ally("ジュズダマ",999999),
    new Enemy("突ンボ"), new Enemy("ジュズダマ"), new Enemy("終焉の門番"),
  ];
  const rows = hp => targets.map((target,i) => new PixiText("  " + target.GetName() +
    (i === 8 ? " [ボス]" : "") + hp));
  class Stats {
    sceneBattle = {getBattleObjList: () => targets};
    clickStatusButton() { this._dialogItem = { children: rows(" HP:100.00%") }; }
  }
  class Effects {
    clickStatusEffectButton() { this._dialogItem = { _targetList: targets, children: rows("") }; }
  }
  class Panel {
    static WEAK_ATTRIBUTE_NODE_PREFIX = "weak";
    _attributeName = "weak1";
    field = new PixiText("突ンボ");
    _layout = {getText: () => this.field};
    onLoadCompleteLayout() {}
    setName(name) { this.field.text = name; }
  }
  class Raid {}
  const scenes = {SceneRaidBossBattle:Raid, SceneIndex:{Instance:{}}};
  ns.api.installBattleText({scenes, scenedata:{SceneStage:{Enemy}, SceneBattle:{
    StatusBattleDialog:Stats, StatusEffectBattleDialog:Effects, BattleCharacterInfoPanel:Panel,
  }}});
  const translated = field => ns.getMeta(field).scope.translate(field.text);
  const stats = new Stats(), effects = new Effects();
  stats.clickStatusButton();
  effects.clickStatusEffectButton();
  for (const [pane,hp] of [[stats," HP:100.00%"],[effects,""]]) {
    assert.deepEqual(pane._dialogItem.children.map(translated),
      ["薏苡","百日菊","百日菊","星光草","カカリア","ジュズダマ","突刺蜻蜓","ジュズダマ","终焉守门人 [首领]"]
        .map(name => "  " + name + hp));
  }
  const panel = new Panel();
  panel.onLoadCompleteLayout();
  assert.equal(translated(panel.field),"突刺蜻蜓");
  panel.setName("Lv.80  終焉の門番");
  assert.equal(translated(panel.field),"Lv.80  终焉守门人");
  scenes.SceneIndex.Instance.CurrentScene = new Raid();
  panel.setName("ナイドルーガー");
  assert.equal(translated(panel.field),"奈德·卢加");
}

const presentSamples = [
  ["世界探索で発見！", "在世界探索中发现！"],
  ["「シハツクリサリス」討伐戦　参加報酬", "「始发之蛹」讨伐战参与奖励"],
  ["「未収録のボス Ａ１」発見者報酬", "「未収録のボス Ａ１」发现者奖励"],
  ["毛玉１００個もらえる！100日間毎日無料ガチャ", "可获得 １００ 个毛球！连续 100 天每日免费抽卡"],
  ["イベントレイドボスを2回召喚しよう 達成報酬", "召唤活动突袭首领 2 次的达成奖励"],
  ["ミストレコラボ記念！探索へ行こう 2/6 達成報酬", "迷雾列车少女联动纪念！出发去探索 2/6 达成奖励"],
  ["ミストレコラボ記念！討伐へ行こう 6/6 達成報酬", "迷雾列车少女联动纪念！出击讨伐 6/6 达成奖励"],
  ["他イベント！討伐へ行こう 1/6 達成報酬", "他イベント！出击讨伐 1/6 达成奖励"],
  ["デイリー探訪　達成報酬", "每日任务巡礼 达成奖励"],
  ["緊急共闘作戦　その3　達成報酬", "紧急协同作战 第3部分的达成奖励"],
  ["「毎月7日or27日はナズナの日！虹の昇華石ステージ」の勲章3 獲得報酬", "「每月 7 日或 27 日是荠菜之日！虹之升华石关卡」勋章 3 获得奖励"],
  ["カケナガァシグモを捕獲　達成報酬", "捕获温泉卵蜘蛛 达成奖励"],
  ["緊急共闘作戦　その1　達成報酬", "紧急协同作战 第1部分的达成奖励"],
  ["緊急共闘作戦　その2　達成報酬", "紧急协同作战 第2部分的达成奖励"],
  ["緊急共闘作戦　その3　達成報酬", "紧急协同作战 第3部分的达成奖励"],
  ["EXダンジョン・世界花の力EXステージをクリア　達成報酬", "通关 EX 副本「世界花之力 EX」 达成奖励"],
  ["「ゆったりゆっくり年越しの湯」の勲章3 獲得報酬", "「悠闲自在的跨年温泉」勋章 3 获得奖励"],
  ["「サンタは夜更かしがお好き」の勲章3 獲得報酬", "「圣诞老人爱熬夜」勋章 3 获得奖励"],
  ["クリスマスキャンペーン！　ログインボーナス 7日目", "圣诞节庆典！登录奖励 第7天"],
  ["マンスリーCPクエスト（前半）4/5 達成報酬", "月度活动任务（前半）4/5 达成奖励"],
  ["ログインボーナス694日目", "登录奖励 第694天"],
  ["ミストレコラボ記念！ログインボーナス 3日目", "迷雾列车少女联动纪念！登录奖励 第3天"],
  ["新春 2027 ログインボーナス 18日目", "新春 2027登录奖励 第18天"],
  ["花の祭り2027イベント報酬", "花の祭り2027 活动奖励"],
  ["メンテナンス延長のお詫び", "维护延长补偿"],
  ["2026/11/27 緊急メンテナンスのお詫び", "2026/11/27 紧急维护补偿"],
  ["11月27日 臨時メンテナンスのお詫び", "11月27日临时维护补偿"],
  ["デイリーミッション達成報酬", "每日任务奖励"],
  ["ウィークリーミッション 報酬", "每周任务奖励"],
  ["  <font color='#ffaabb'>ログインボーナス694日目</font>", "  <font color='#ffaabb'>ログインボーナス694日目</font>"],
  ["このログインボーナスのお知らせ", "このログインボーナスのお知らせ"],
];
for (const [source, expected] of presentSamples) {
  assert.equal(ns.api.translatePresentSource(source), expected, source);
  assert.equal(ns.api.numbers(source), ns.api.numbers(expected), source);
  assert.equal(ns.api.sameTags(source, expected), true, source);
}
for (const profile of newYearProfiles) {
  const name = profile.names[0];
  assert.equal(ns.api.transform(name), profile.displayName);
  assert.equal(ns.api.transform("★6" + name), "★6" + profile.displayName);
  for (const [source, target] of profile.abilities) {
    const styles = {};
    const html = source.replace(/【([^】]+)】/gu, (_, keyword) => {
      const index = Object.keys(profile.keywords).indexOf(keyword);
      assert.ok(index >= 0, keyword);
      const tag = "id" + index;
      styles[tag] = {};
      return "<" + tag + ">" + keyword + "</" + tag + ">";
    });
    const rendered = ns.api.translateRichText(html, styles);
    assert.equal(rendered.replace(/<[^>]*>/gu, ""), target.replace(/[【】]/gu, ""));
    for (const tag of Object.keys(styles)) assert.ok(rendered.includes("<" + tag + ">"), source);
  }
}
assert.equal(ns.api.transform("ススキ"), "芒草");
assert.equal(ns.api.transform("アシ"), "アシ");
assert.equal(ns.api.transform("パンパスグラス(未収録衣装)"), "パンパスグラス(未収録衣装)");
assert.equal(ns.api.transform("光輝と雄大な槍"), "光辉与壮阔之枪");
assert.equal(ns.api.transform("新春と光輝な杖"), "新春与光辉之杖");
assert.equal(ns.api.transform("新春と幸せなな扇子"), "新春与幸福之折扇");
assert.equal(ns.api.transform("万華祭の贈り物"), "万华祭的礼物");
assert.equal(ns.api.transform("パンパスグラスの新年"), "蒲苇的新年");
const stageCases = [
  ["キャラ紹介：ネリネ", "角色介绍：娜丽花"],
  ["キャラ紹介：パンパスグラス", "角色介绍：蒲苇"],
  ["キャラ紹介：プルメリア", "角色介绍：鸡蛋花"],
  ["月曜極限任務　選ばれし者の試練", "周一极限任务　天选者的试炼"],
  ["火曜極限任務　選ばれし者の試練", "周二极限任务　天选者的试炼"],
  ["木曜極限任務 選ばれし者の試練", "周四极限任务　天选者的试炼"],
  ["金曜極限任務　選ばれし者の試練", "周五极限任务　天选者的试炼"],
  ["第一部 任務1　フォス丘陵地", "第一部 任务1　芙丝丘陵"],
  ["1-1　橋の下奇襲戦", "1-1　桥下奇袭战"],
  ["第四部　討伐任務9-5", "第四部　讨伐任务9-5"],
  ["第２５０階層 ターン制限:９９", "第２５０层　回合限制：９９"],
  ["コア級(高難易度★6)", "核心级（高难度★6）"],
  ["被ダメージを80000以下でクリア", "受到的伤害不超过80000并通关"],
  ["メインストーリー第4部 最終任務・後編", "主线故事第4部　最终任务·后篇"],
  ["メインストーリー第7部 任務10", "主线故事第7部　任务10"],
  ["一話　初仕事", "一话　初次任务"],
  ["月曜任務　ウィンターローズ防衛戦", "周一任务　冬之蔷薇防卫战"],
  ["黄金の世界花『ザフラ・アルアマル』", "黄金世界花「扎夫拉·阿马尔」"],
  ["Lv.250  オヨゲナイモムシ", "Lv.250  旱鸭子幼虫"],
  ["LV??　カラクリメガロマックス", "LV??　机关巨无霸"],
  ["緊急任務　ゆったりゆっくり年越しの湯", "紧急任务　悠闲自在的跨年温泉"],
  ["仕事納まらず！？", "年底还收不了工！？"],
  ["いざ桃源郷！", "出发，去桃源乡！"],
  ["【お試しCQ1】プルメリア", "【试看CQ1】鸡蛋花"],
  ["【お試しCQ1】パンパスグラス", "【试看CQ1】蒲苇"],
  ["【お試しCQ1】ネリネ", "【试看CQ1】娜丽花"],
  ["ゆったりゆっくり年越しの湯", "悠闲自在的跨年温泉"],
  ["緊急任務　ゆったりゆっくり年越しの湯(年末年始)", "紧急任务　悠闲自在的跨年温泉(年末年初)"],
  ["アルカの年越し", "阿尔卡的跨年夜"],
  ["人世一夜の大晦日", "人世一夜的除夕"],
  ["イソガシ年始のご挨拶", "忙碌幼虫来拜年"],
  ["Lv.80  カケナガァシグモ", "Lv.80  温泉卵蜘蛛"],
  ["緊急任務　サンタは夜更かしがお好き", "紧急任务　圣诞老人爱熬夜"],
  ["聖夜の1日5回 アンプルゥ・上 ダンジョン", "圣夜 1 天 5 次 安瓿·上副本"],
  ["1日5回 アンプルゥ・上 ダンジョン", "1 天 5 次 安瓿·上副本"],
  ["Lv.80  プレゼントクバリモス", "Lv.80  派礼物蛾"],
  ["LV??　クリスマスネナイ", "LV??　圣诞不睡虫"],
  ["Lv.250  未収録の害虫", "Lv.250  未収録の害虫"],
];
for (const [source,expected] of stageCases) assert.equal(ns.api.transform(source),expected,source);
for (const name of ["イチネンハエー", "パーリィピューパー"]) {
  assert.equal(ns.api.transform(`Lv.80 ${name}`), `Lv.80 ${catalog.ui.scopedEntries.insectBookName[name]}`);
}
for (const [source, expected] of [
  ["クリスマスキャラ交換チケット2026", "圣诞节角色兑换券2026"],
  ["ミストレコラボキャラ復刻交換チケット2026", "迷雾列车少女联动复刻角色兑换券2026"],
  ["スペシャル交換チケット(復刻ミストレコラボ2026)", "特别兑换券(迷雾列车少女联动复刻2026)"],
  ["★6キャラ選択券(復刻ブロス)", "★6 角色自选券(复刻布洛丝)"],
  ["シギラリア(水着)団長補佐任命権", "团长辅佐任命权（封印木［泳装］）"],
  ["スキン交換チケット(ミストレコラボ2026)", "皮肤兑换券（迷雾列车少女联动 2026）"],
]) {
  assert.equal(ns.api.getItemTranslation(source), expected);
  assert.equal(ns.api.transform(source, undefined, false, false, "original"), source);
}
// Exchange deadlines include both server-provided labels and calculated reset times.
for (const [source, expected] of [
  ["交換期限:2026/12/31 23:59:59まで", "兑换期限：2026/12/31 23:59:59 截止"],
  ["交換期限:12/31 23:59まで", "兑换期限：12/31 23:59 截止"],
  ["交換期限:1/5メンテナンスまで", "兑换期限：截至 1/5 维护前"],
  ["交換期限:2026/1/5メンテナンスまで", "兑换期限：截至 2026/1/5 维护前"],
  ["交換期限： 2027/2/9 08:01:03まで", "兑换期限：2027/2/9 08:01:03 截止"],
  ["交換期限:無期限", "兑换期限：无期限"],
  ["交換期限:2026/12/31 23:59", "兑换期限：2026/12/31 23:59"],
]) {
  assert.equal(ns.api.transform(source), expected, source);
  assert.equal(ns.api.transform(source, undefined, false, false, "original"), source);
}
// Check the separate exchange description for each localized appointment item.
for (const [id, name] of [
  [3428,"ほっぺちゃん"], [3429,"アルカ"], [4004,"アネモネ"], [4020,"ジュズダマ(パラレルメサイア)"],
  [4079,"オシロイバナ"], [4080,"ヒガンバナ"], [4082,"サンカクサボテン"],
  [4113,"パディントン"], [4135,"シギラリア(水着)"], [4145,"ハシリドコロ(愛のギフト)"],
]) {
  const label = ns.api.getItemTranslation(name + "団長補佐任命権");
  assert.match(label, /^团长辅佐任命权（.+）$/u, String(id));
  const detail = "団長補佐変更で「" + name + "」が解放されます。";
  const expected = "解锁团长辅佐「" + label.slice("团长辅佐任命权（".length, -1) + "」。";
  assert.equal(showExchangeDetail(name + "団長補佐任命権", detail).output, expected, String(id));
  const unknown = showExchangeDetail("未収録の道具", detail);
  assert.equal(unknown.output, exchangeField.text, String(id));
  assert.equal(unknown.local, false, String(id));
  assert.equal(ns.api.transform(detail), expected, String(id));
  assert.equal(ns.api.transform(detail.replace("が解放", "が\n解放")), expected, String(id));
  assert.equal(ns.api.transform(detail, undefined, false, false, "original"), detail);
}
for (const name of ["シギラリア", "ヒャクニチソウ(パラレルメサイア)", "未収録"]) {
  const detail = "団長補佐変更で「" + name + "」が解放されます。";
  assert.equal(ns.api.transform(detail), detail);
}
class CampaignMissionRow {
  _container = { children: [] };
  createTitle({ name }) { this._container.children.push(new PixiText(name, textStyle())); }
  createCondition({ description }) {
    this._container.children.push(new PixiText(description.replace("キャンペーン中", "キャンペーン\n中"), textStyle()));
  }
}
ns.api.installMissionText({ UIcomponent: { MissionListItem: CampaignMissionRow } });
const campaignMissionRow = new CampaignMissionRow();
for (const [name, description, title, condition] of [
  ["討伐へ行こう 6/6", "討伐に120回出撃してクリアする", "出击讨伐 6/6", "完成 120 次讨伐"],
  ["レイドボスと戦おう 4/5", "レイドボスと10回戦闘する", "挑战突袭首领 4/5", "与突袭首领战斗 10 次"],
  ["探索へ行こう 2/5", "探索を12回プレイする", "出发去探索 2/5", "进行 12 次探索"],
]) {
  campaignMissionRow.createTitle({ name: `ミストレコラボ記念！${name}` });
  campaignMissionRow.createCondition({ description: `キャンペーン中に${description}` });
  const [titleField, conditionField] = campaignMissionRow._container.children.slice(-2);
  assert.equal(titleField.updateText(false), `迷雾列车少女联动纪念！${title}`);
  assert.equal(conditionField.updateText(false), `活动期间${condition}`);
}
for (const [name, description, title, condition] of [
  ["カケナガァシグモを捕獲", "「ゆったりゆっくり年越しの湯」に\n出現するボスを5体討伐", "捕获温泉卵蜘蛛", "讨伐「悠闲自在的跨年温泉」中的 5 只首领"],
  ["緊急共闘作戦　その1", "「ゆったりゆっくり年越しの湯」で\n出現するレイドボスと1回戦闘する", "紧急协同作战·第 1 项", "与「悠闲自在的跨年温泉」中的突袭首领交战 1 次"],
  ["緊急共闘作戦　その2", "「ゆったりゆっくり年越しの湯」で\n出現するレイドボスと3回戦闘する", "紧急协同作战·第 2 项", "与「悠闲自在的跨年温泉」中的突袭首领交战 3 次"],
  ["緊急共闘作戦　その3", "「ゆったりゆっくり年越しの湯」で\n出現するレイドボスと5回戦闘する", "紧急协同作战·第 3 项", "与「悠闲自在的跨年温泉」中的突袭首领交战 5 次"],
  ["EXダンジョン・世界花の力EXステージをクリア", "「ゆったりゆっくり年越しの湯」\n世界花の力EXステージを1回クリア", "通关 EX 副本「世界花之力 EX」", "通关「悠闲自在的跨年温泉」的世界花之力 EX 关卡 1 次"],
  ["未収録の任務", "「別のイベント」で出現するレイドボスと3回戦闘する", "未収録の任務", "「別のイベント」で出現するレイドボスと3回戦闘する"],
  ["マンスリーCPクエスト（前半）4/5", "キャンペーン中に探索を24回プレイする", "月度活动任务（前半）4/5", "活动期间进行 24 次探索"],
  ["マンスリーCPクエスト（後半）1/5", "キャンペーン中に討伐に10回出撃してクリアする", "月度活动任务（后半）1/5", "活动期间完成 10 次讨伐"],
  ["マンスリーCPクエスト（後半）5/5", "キャンペーン中に討伐に50回出撃してクリアする", "月度活动任务（后半）5/5", "活动期间完成 50 次讨伐"],
  ["新たな時代へ その10", "七部 十章　四話　大地の奥底に潜むものをクリアする", "迈向新时代·第 10 项", "通关第七部第十章第四话「潜伏于大地深处之物」"],
  ["新たな時代へ その11", "七部 最終章　四話　新たなる勇者をクリアする", "迈向新时代·第 11 项", "通关第七部最终章第四话「新的勇者」"],
]) {
  campaignMissionRow.createTitle({ name });
  campaignMissionRow.createCondition({ description });
  const [titleField, conditionField] = campaignMissionRow._container.children.slice(-2);
  assert.equal(titleField.updateText(false), title);
  assert.equal(conditionField.updateText(false), condition);
}
assert.equal(ns.api.transform("【お試しCQ1】シギラリア"), "【试看CQ1】封印木");
assert.equal(ns.api.transform("【お試しCQ1】ブロス"), "【试看CQ1】布洛丝");
assert.equal(ns.api.transform("【お試しCQ1】ナンテン"), "【试看CQ1】南天竹");
assert.equal(ns.api.transform("【お試しCQ1】アサガオ"), "【试看CQ1】牵牛花");
assert.equal(ns.api.transform("第七部 最終任務　勇者たちの胎動"), "第七部 最终任务　勇者们的胎动");
assert.equal(ns.api.transform("メインストーリー第7部 最終任務"), "主线故事第7部　最终任务");
assert.equal(ns.api.transform("特殊極限任務　超極指定殲滅戦"), "特殊极限任务　超极指定歼灭战");
assert.equal(ns.api.transform("VS超極指定害虫ヴァロアミルベ"), "挑战超极指定害虫瓦罗亚米尔贝");
assert.equal(catalog.ui.scopedEntries.navigationCharacterSelect["ハシリドコロ"], "东莨菪");
assert.equal(catalog.ui.scopedEntries.navigationCharacterSelect["愛のギフト"], "爱的礼物");
assert.equal(ns.api.transform("ハシリドコロ"), "东莨菪");
assert.equal(catalog.ui.entries["ハシリドコロ"], undefined);
assert.equal(ns.api.transform("7日継続ログインボーナスですわ。"), "这是连续登录7天的奖励哦。");
assert.equal(ns.api.getItemTranslation("聖夜のマグカップ2026"), "圣夜马克杯2026");
assert.equal(ns.api.getItemTranslation(" 4コマ劇場スキンパック<br/>第45弾"), " 4格剧场皮肤礼包<br/>第45弹");
assert.equal(ns.api.getItemTranslation("4コマ劇場スキンパック第45弾"), "4格剧场皮肤礼包第45弹");
// Phase 4.1: 2027 New Year holdable tickets & vouchers (4148, 4149, 4169, 4178, 4183) + live ticket pool 6650.
for (const [source, expected] of [
  ["年明けCP★6キャラ1体確定11連ガチャチケット2027", "新年活动★6角色必出1名11连扭蛋券2027"],
  ["★6交換チケット(年末年始カムバック2027)", "★6 兑换券(年末年初回归2027)"],
  ["新春キャラ交換チケット2027", "新春角色兑换券2027"],
  ["★6キャラ選択券(新春2027)", "★6 角色自选券(新春2027)"],
  ["『いねむり姫の冒険』応援キャンペーンガチャチケット", "『瞌睡公主的冒险』应援活动扭蛋券"],
]) {
  assert.equal(ns.api.getItemTranslation(source), expected, source);
  assert.equal(ns.api.transform(source), expected, source);
  assert.equal(ns.api.transform(source, undefined, false, false, "original"), source, source);
}
assert.equal(ns.api.transform("『いねむり姫の冒険』応援CPガチャチケット", undefined, false, false, "local"), "『瞌睡公主的冒险』应援活动扭蛋券");
assert.equal(ns.api.transform("『いねむり姫の冒険』応援CPガチャチケット", undefined, false, false, "original"), "『いねむり姫の冒険』応援CPガチャチケット");
// Phase 4.2: Protected gacha pool items (4150-4168, 4170-4177 including both 梅/竹/松 sets by ID, 4179) stay original Japanese.
for (const [id, name] of [
  [4150, "パンパスグラス(新春)/プルメリア(新春)出現率アップガチャ"],
  [4151, "パンパスグラス(新春)/プルメリア(新春)ステップアップガチャ①"],
  [4152, "パンパスグラス(新春)/プルメリア(新春)ステップアップガチャ②"],
  [4153, "パンパスグラス(新春)/プルメリア(新春)ステップアップガチャ③"],
  [4154, "パンパスグラス(新春)/プルメリア(新春)ステップアップガチャ④"],
  [4155, "【有償限定】復刻特別キャラピックアップガチャ ネムノキ(夢想の小悪魔)"],
  [4156, "年末年始！5種のスペシャル交換チケットセットガチャ"],
  [4157, "【有償限定】特別キャラピックアップガチャ アルカ(初夢)"],
  [4158, "ネリネ(新春)出現率アップガチャ"],
  [4159, "ネリネ(新春)ステップアップガチャ①"],
  [4160, "ネリネ(新春)ステップアップガチャ②"],
  [4161, "ネリネ(新春)ステップアップガチャ③"],
  [4162, "ネリネ(新春)ステップアップガチャ④"],
  [4163, "マンリョウ(寿ぎの花神衣)出現率アップガチャ"],
  [4164, "マンリョウ(寿ぎの花神衣)ステップアップガチャ①"],
  [4165, "マンリョウ(寿ぎの花神衣)ステップアップガチャ②"],
  [4166, "マンリョウ(寿ぎの花神衣)ステップアップガチャ③"],
  [4167, "マンリョウ(寿ぎの花神衣)ステップアップガチャ④"],
  [4168, "新春衣装 特別ピックアップガチャ"],
  [4170, "謹賀新年！福袋ガチャ2027大"],
  [4171, "謹賀新年！福袋ガチャ2027小"],
  [4172, "新・毎月7日と27日はナズナの日！レコメンドガチャ！梅"],
  [4173, "新・毎月7日と27日はナズナの日！レコメンドガチャ！竹"],
  [4174, "新・毎月7日と27日はナズナの日！レコメンドガチャ！松"],
  [4175, "新・毎月7日と27日はナズナの日！レコメンドガチャ！梅"],
  [4176, "新・毎月7日と27日はナズナの日！レコメンドガチャ！竹"],
  [4177, "新・毎月7日と27日はナズナの日！レコメンドガチャ！松"],
  [4179, "謹賀新年！有償限定キャラ福袋ガチャ2027"],
]) {
  assert.equal(ns.api.getItemTranslation(name), undefined, `${id}:${name}`);
  assert.equal(ns.api.transform(name), name, `${id}:${name}`);
}
// Phase 4.2: Pack 710475 (4koma skin pack #46) and Nazuna Day packs (710476-710479) + 2027/1/5 stone bonus descriptions.
assert.ok(catalog.ui.skinShop.packIds.includes(710475));
for (const [source, expected] of [
  [" 4コマ劇場スキンパック<br/>第46弾", " 4格剧场皮肤礼包<br/>第46弹"],
  [" 4コマ劇場スキンパック\n第46弾", " 4格剧场皮肤礼包\n第46弹"],
  ["4コマ劇場スキンパック<br/>第46弾", "4格剧场皮肤礼包<br/>第46弹"],
  ["4コマ劇場スキンパック\n第46弾", "4格剧场皮肤礼包\n第46弹"],
  ["4コマ劇場スキンパック第46弾", "4格剧场皮肤礼包第46弹"],
  ["イオノシジウム(4コマ劇場)", "小文心兰(4格剧场)"],
  ["カタバミ(4コマ劇場)", "酢浆草(4格剧场)"],
  ["毎月7日と27日は<br/>ナズナの日！パック", "每月7日与27日<br/>荠菜之日！礼包"],
  ["毎月7日と27日は\nナズナの日！パック", "每月7日与27日\n荠菜之日！礼包"],
  ["毎月7日と27日はナズナの日！パック", "每月7日与27日荠菜之日！礼包"],
  ["毎月7日と27日は<br/>ナズナの日！スペシャルパック", "每月7日与27日<br/>荠菜之日！特别礼包"],
  ["毎月7日と27日は\nナズナの日！スペシャルパック", "每月7日与27日\n荠菜之日！特别礼包"],
  ["毎月7日と27日はナズナの日！スペシャルパック", "每月7日与27日荠菜之日！特别礼包"],
]) {
  assert.equal(ns.api.getItemTranslation(source), expected, source);
}
assert.equal(ns.api.getItemTranslation("カンナ(4コマ劇場)"), undefined);
assert.equal(ns.api.transform("2027/1/5メンテまで"), "2027/1/5 维护前");
assert.equal(
  ns.api.transform("このアイテムパックは2027年1月5日メンテナンス前まで利用できます。"),
  "本礼包可使用至 2027 年 1 月 5 日维护前。"
);
assert.equal(
  ns.api.transform("毎月7日と27日はナズナの日！おすすめパックを1000DMMポイントで購入できます！このアイテムパックは本日中まで利用できます。 "),
  "每月 7 日与 27 日是荠菜之日！推荐礼包可用 1000 DMM 点数购买！本礼包仅限当日使用。 "
);
assert.equal(
  ns.api.transform("毎月7日と27日はナズナの日！おすすめパックを3000DMMポイントで購入できます！このアイテムパックは本日中まで利用できます。 "),
  "每月 7 日与 27 日是荠菜之日！推荐礼包可用 3000 DMM 点数购买！本礼包仅限当日使用。 "
);
assert.equal(
  ns.api.transform("毎月7日と27日はナズナの日！おすすめパックを1,000DMMポイントで購入できます！このアイテムパックは本日中まで利用できます。"),
  "每月 7 日与 27 日是荠菜之日！推荐礼包可用 1,000 DMM 点数购买！本礼包仅限当日使用。"
);
assert.equal(ns.api.transform("このアイテムパックは本日中まで利用できます。"), "本礼包仅限当日使用。");
assert.equal(
  ns.api.transform("華霊石(有償)3000個＋華霊石(無償)3000個セット。※華霊石(有償)の有効期間は購入後180日間です。この華霊石増量キャンペーンは2027年1月5日メンテナンスまで利用できます。"),
  "华灵石（付费）3000个＋华灵石（免费）3000个套装。※华灵石（付费）的有效期为购买后180天。本次华灵石增量活动可使用至2027年1月5日维护前。"
);
// Phase 5: Home recovery label, Navigator 27 (1003 day counts & no raw placeholder), Comeback / New Year movie prompts, and Garden English BGM retention.
assert.equal(ns.api.transform("回復まで"), "距恢复");
for (const days of ["1", "7", "30", "100", "３６５"]) {
  assert.equal(ns.api.transform(`${days}日継続ログインボーナスですわ。`), `这是连续登录${days}天的奖励哦。`);
}
assert.equal(ns.api.transform("{1}日継続ログインボーナスですわ。"), "{1}日継続ログインボーナスですわ。");
assert.equal(ns.api.getItemTranslation("カノコソウ(メイド)団長補佐任命権"), undefined);
assert.equal(ns.api.transform("プッシュでスキップ"), "点击跳过");
assert.equal(ns.api.translatePresentSource("カムバックログインボーナス"), "回归登录奖励");
assert.equal(
  ns.api.transform("ムービーを再生しますか？\n通信環境によっては読み込みに時間がかかる場合があります。\n※データ量があるため、Wi-Fi接続時に再生されることを推奨します"),
  "要播放影片吗？\n加载时间因网络环境而异。\n※数据量较大，建议连接 Wi-Fi 后播放。"
);
assert.equal(ns.api.transform("ムービーをスキップしますか？"), "是否要跳过影片？");
for (const bgm of ["Ancient Messiah", "ephemeral", "Will of the Planet", "The Never-ending Stage", "Parallel Messiah"]) {
  assert.equal(ns.api.transform(bgm, undefined, false, true), bgm);
}
assert.equal(ns.api.getItemTranslation("GAMES15周年記念パック"), "GAMES15周年纪念礼包");
assert.equal(
  ns.api.transform("GAMES15周年記念パックを5000DMMポイントで購入できます！2026年12月27日23:59まで利用できます。"),
  "GAMES15周年纪念礼包可用 5000 DMM 点数购买！可使用至 2026 年 12 月 27 日 23:59。"
);
assert.equal(ns.api.transform("華霊石増量キャンペーンD"), "华灵石增量活动D");
assert.equal(
  ns.api.transform("華霊石(有償)10000個＋華霊石(無償)10000個セット。※華霊石(有償)の有効期間は購入後180日間です。この華霊石増量キャンペーンは2026年12月21日メンテナンスまで利用できます。"),
  "华灵石（付费）10000个＋华灵石（免费）10000个套装。※华灵石（付费）的有效期为购买后180天。本次华灵石增量活动可使用至2026年12月21日维护前。"
);
assert.equal(ns.api.getItemTranslation("復刻ミストレコラボ記念！<br/>庭園テーマセットパック"), undefined);
assert.equal(ns.api.getItemTranslation("復刻ナズナ特別スキンパック<br/>「ミストトレインガールズ」"), undefined);
for (const retired of [
  "「サンタは夜更かしがお好き」に出現するボスを5体討伐",
  "「サンタは夜更かしがお好き」ステージを3回クリアする",
  "「サンタは夜更かしがお好き」世界花の力EXステージを1回クリア",
  "シハツクリサリスを捕獲",
  "「花の世界の向こうから」に出現するボスを5体討伐",
  "「花の世界の向こうから」で出現するレイドボスと3回戦闘する",
  "「花の世界の向こうから」世界花の力EXステージを1回クリア",
]) {
  assert.equal(ns.api.getMissionEntry(retired), undefined);
  assert.equal(ns.api.translatePattern(retired, catalog.ui.compiledMissionPatterns), undefined);
}
assert.equal(ns.api.getItemTranslation("ミストレコラボ記念！スペシャルスキンパックA"), undefined);
assert.equal(ns.api.transform("花の世界の向こうから～トライアゲイン～"), "来自花界彼方～再度启程～");
for (const [source, expected] of [
  ["凍てつく銀の暗殺者", "冰封的银色暗杀者"],
  ["碧き楽園の狂信徒", "碧绿乐园的狂信徒"],
  ["燦々たる虚像の英雄", "耀眼的虚像英雄"],
  ["幽谷に彷徨う月の姫", "徘徊幽谷的月之公主"],
  ["焦がれる丘園の怪物", "憧憬丘园的怪物"],
  ["夢見る箱庭の古竜", "箱庭中做梦的古龙"],
]) {
  assert.equal(ns.api.transform(source), expected);
  assert.equal(ns.api.getMissionEntry(source), expected);
  assert.equal(catalog.ui.leaderCard.titles[source], expected);
  assert.equal(ns.api.transform(`【封印の古代花騎士】　${source}`), `【被封印的古代花骑士】　${expected}`);
  assert.equal(ns.api.transform(`封印の古代花騎士『${source}』`), `被封印的古代花骑士『${expected}』`);
}
assert.equal(ns.api.transform("VS楽園の創始者"), "挑战乐园的创始者");
assert.equal(ns.api.translatePattern("VS封印の古代花騎士「VS暗殺者シター」をクリアする",
  ns.state.catalog.ui.compiledMissionPatterns), "通关对战被封印的古代花骑士的关卡「VS 暗杀者西塔」");
assert.equal(ns.api.translateStageEnemy("終焉の門番"),"終焉の門番");
const mapSource = "断崖の水都ロータスルート";
class MapLayer {
  addCenterAlignedText(source) { return new PixiText(source); }
}
ns.api.installWrapBounds({scenedata:{SceneTrueWorldMap:{AbstractTrueWorldMapLayer:MapLayer}}});
const place = new MapLayer().addCenterAlignedText(mapSource);
place.updateText();
assert.equal(place.text,mapSource);
assert.equal(ns.getMeta(place).rendered.output,"断崖水都莲花航路");
const unknownPlace = new MapLayer().addCenterAlignedText("未知の緯度");
assert.equal(ns.getMeta(unknownPlace).scope,undefined);
const spoiler = Object.keys(folders.ui.json["stage-confirmations.json"].htmlEntries)[0];
const translatedSpoiler = ns.api.translateRichSource(spoiler);
assert.match(translatedSpoiler,/千年前的威胁篇/u);
assert.equal(ns.api.sameTags(spoiler,translatedSpoiler),true);
const hintLayout = "dialog_stage_clear_hint";
const hintGame = { ui: { layout: { Layouter: class { getText() { return new PixiText(); } } } },
  consts: { layouts: { [hintLayout]: hintLayout, event_karakuri_confirmation: "event_karakuri_confirmation" }, components: {} } };
ns.api.installLayouter(hintGame);
for (const layout of [hintLayout, "event_karakuri_confirmation"]) {
  const dialog = Object.assign(new hintGame.ui.layout.Layouter(), { _layoutName: layout });
  const field = dialog.getText("abilityName2");
  field.text = "3回回避するごとに、害虫弱体化";
  field.updateText();
  assert.equal(ns.getMeta(field).rendered.output, "每回避3次，害虫弱化");
  assert.equal(ns.getMeta(field).bounds[0], layout === hintLayout ? 550 : 240);
  assert.equal(field.text, "3回回避するごとに、害虫弱体化");
  assert.equal(ns.getMeta(dialog.getText("other")).scope, undefined);
}
const [giftSource, giftOutput] = presentSamples[0];
assert.equal(ns.api.transform(giftSource), giftSource);
assert.match(Object.assign(new NewsParam(), { textSubB: giftSource }).createBase().text, /\n原版分行$/u);
const received = "配布日：2026/11/01 09:15:02 受取期限：2027/01/02 23:59:59";
const accepted = "受取日：2026/11/01 09:15:02 受取期限：無期限";
for (const [width, y, dateY, source, date, dateOutput] of [
  [385, 36, 70, giftSource, received, "分发日期：2026/11/01 09:15:02 领取期限：2027/01/02 23:59:59"],
  [450, 48, 88, presentSamples[8][0], accepted, "领取日期：2026/11/01 09:15:02 领取期限：无期限"],
]) {
  wrapGame.system = { Platform: { isPCHTML5: width === 385 } };
  const row = Object.assign(new PresentParam(), { width, y, TEXT_POS_Y: dateY, textSubA: source, textSubB: date,
    WORDWRAPWIDTH_PC: 385, WORDWRAPWIDTH_SP: 450 }).create();
  assert.equal(row.text, source);
  assert.deepEqual(Array.from(ns.getMeta(row).bounds), [width, dateY - y - 2]);
  assert.equal(ns.getMeta(row).scope.minFontSize, 8);
  row.updateText();
  assert.equal(ns.getMeta(row).rendered.output, source === giftSource ? giftOutput : presentSamples[8][1]);
  const field = row.getChildByName("subB");
  assert.equal(field.text, date);
  const [dateWidth, , singleLine] = ns.getMeta(field).scope.bounds;
  assert.equal(dateWidth, width);
  assert.equal(singleLine, true);
  field.updateText();
  assert.equal(ns.getMeta(field).rendered.output, dateOutput);
}

const glossaryGame = {
  ui: { layout: { Layouter: class { getText() { return new PixiText(); } } } },
  consts: {
    layouts: { workroom_glossary: "glossary", workroom_glossary_list: "glossary-row" },
    components: { workroom_glossary: { nameText: "name", readingText: "reading" },
      workroom_glossary_list: { titleText: "title" } },
  },
};
ns.api.installLayouter(glossaryGame);
const treeName = "生命樹ナーエ";
const protectedTreeName = ns.api.otherEntityText.has(treeName);
ns.api.otherEntityText.add(treeName);
try {
  for (const [layout, fieldName] of [["glossary", "name"], ["glossary-row", "title"]]) {
    const layouter = Object.assign(new glossaryGame.ui.layout.Layouter(), { _layoutName: layout });
    const field = layouter.getText(fieldName);
    field.text = treeName;
    field.updateText();
    assert.equal(field.text, treeName);
    assert.equal(ns.getMeta(field).rendered.output, "生命树娜艾");
    assert.equal(field.drawnStyle.fontFamily, ns.api.chineseFont);
  }
  const reading = Object.assign(new glossaryGame.ui.layout.Layouter(), { _layoutName: "glossary" }).getText("reading");
  assert.equal(ns.getMeta(reading).scope, undefined);
  assert.equal(ns.api.transform(treeName), treeName);
} finally {
  if (!protectedTreeName) ns.api.otherEntityText.delete(treeName);
}

const archiveReportFixture = Object.entries(catalog.ui.scopedEntries.archiveBody)
  .find(([source]) => source.startsWith("【フォスの花嫁】"));
const archiveColorFixture = "<font color=#FF8E00>試験</font>";
const archiveColorTarget = "<font color=#FF8E00>测试</font>";
const colorCode = (source) => source.replace(/color=(#[0-9A-F]{6})/gu, "color='$1'");
const archiveUtil = { ...StringUtil, replaceColorCode: colorCode };
class ArchiveGlossary {
  setDescriptionText() {
    return archiveUtil.convertHtml(archiveUtil.replaceColorCode(this._selectBannerData.text), textStyle());
  }
}
class ArchiveReport {
  createText() {
    return archiveUtil.convertHtml(this.masterAlbumReportData.text, textStyle());
  }
}
class ArchiveCardParameter {
  setValentineParameter(card) {
    this._message = card.message.replaceAll("<br>", "\n").replace("%user%", archiveUser.UserName);
    const signature = this._message.lastIndexOf("\n");
    this._rightText = this._message.slice(signature);
    this._message = this._message.slice(0, signature);
  }
  setChristmasParameter(card) {
    return this.setValentineParameter(card);
  }
}
class ArchiveCardScene {
  setText(field) { field.style.lineHeight = 26; }
}
const archiveUser = { UserName: "$&・ウェスレイ" };
const archiveGame = {
  scenes: { SceneWorkRoomGlossary: ArchiveGlossary, SceneWorkRoomDReportInternal: ArchiveReport,
    CharacterMessageCardParameter: ArchiveCardParameter, SceneCharacterMessageCard: ArchiveCardScene,
    MessageType: { TEXT: 1 } },
  util: { StringUtil: archiveUtil },
  userdata: { UserData: { Instance: archiveUser } },
};
ns.api.installRichItemMessages(archiveUtil);
ns.api.installArchive(archiveGame);
ns.api.installArchive(archiveGame);
const archiveBody = ns.state.catalog.ui.scopedEntries.archiveBody;
archiveBody[archiveColorFixture] = archiveColorTarget;
const archiveExample = Object.freeze({ text: archiveColorFixture });
const glossaryOutput = Object.assign(new ArchiveGlossary(), { _selectBannerData: archiveExample }).setDescriptionText();
assert.equal(glossaryOutput.text, "<style_0>测试</style_0>");
assert.equal(glossaryOutput.styles.style_0.fill, "#FF8E00");
assert.equal(glossaryOutput.styles.style_0.fontFamily, ns.api.chineseFont);
assert.equal(archiveUtil.replaceColorCode(archiveExample.text), colorCode(archiveColorFixture));
assert.equal(archiveUtil.convertHtml(colorCode(archiveColorFixture), textStyle()).text, "<style_0>試験</style_0>");
delete archiveBody[archiveColorFixture];
const originalReport = Object.freeze({ text: archiveReportFixture[0] });
const archiveOutput = Object.assign(new ArchiveReport(), { masterAlbumReportData: originalReport }).createText();
assert.match(archiveOutput.text, /^【芙丝的新娘】/u);
assert.equal(archiveOutput.styles.style_0.fill, "#FF8E00");
assert.equal(originalReport.text, archiveReportFixture[0]);

const [archiveCardSource, archiveCardTarget] = Object.entries(catalog.ui.scopedEntries.archiveCard)
  .find(([source]) => source.startsWith("%user%") && source.includes("チョコです"));
const archiveCard = Object.freeze({messageType:1, message:archiveCardSource});
const archiveParameter = new ArchiveCardParameter();
archiveParameter.setValentineParameter(archiveCard);
const renderedCard = archiveCardTarget.replace("%user%", () => archiveUser.UserName).split("<br>");
assert.equal(archiveParameter._message, renderedCard.slice(0, -1).join("\n"));
assert.equal(archiveParameter._rightText, "\n" + renderedCard.at(-1));
const archiveScene = Object.assign(new ArchiveCardScene(), {_characterMessageCardParameter:archiveParameter});
const archiveText = new PixiText(archiveParameter._message);
archiveScene.setText(archiveText);
archiveText.updateText();
assert.equal(ns.getMeta(archiveText).rendered.output, archiveParameter._message);
assert.equal(archiveText.drawnStyle.fontFamily, ns.api.chineseFont);
archiveParameter.setValentineParameter({messageType:1, message:"未収録のカード<br>署名"});
assert.equal(Object.keys(folders.archive.json["archive-christmas-cards.json"].scopedEntries.archiveCard).length, 497);
const [xmasCardSource, xmasCardTarget] = Object.entries(folders.archive.json["archive-christmas-cards.json"].scopedEntries.archiveCard)
  .find(([source]) => source.includes("%user%"));
archiveParameter.setChristmasParameter(Object.freeze({messageType:1, message:xmasCardSource}));
const renderedXmas = xmasCardTarget.replace("%user%", () => archiveUser.UserName).split("<br>");
assert.equal(archiveParameter._message, renderedXmas.slice(0, -1).join("\n"));
assert.equal(archiveParameter._rightText, "\n" + renderedXmas.at(-1));
archiveParameter.setChristmasParameter({messageType:1, message:"未収録のクリスマスカード<br>未収録キャラ"});
assert.equal(archiveParameter._message, "未収録のクリスマスカード");
archiveText.text = archiveParameter._message;
archiveScene.setText(archiveText);
archiveText.updateText();
assert.equal(ns.getMeta(archiveText).scope, undefined);
assert.equal(archiveText.drawnStyle.fontFamily, "migmix1M");

{
  // Single-source-of-truth regressions after deduplicating item-catalog.json against gacha, archive, garden, and character dictionaries.
  const itemCatalog = folders.items.json["event-and-common-items.json"];
  assert.equal(Object.hasOwn(itemCatalog.materialEntries, "11連★5確定特別ガチャチケット"), false);
  assert.equal(ns.api.getItemTranslation("11連★5確定特別ガチャチケット"), "11连★5必出特别扭蛋券");
  assert.equal(ns.api.translateGachaText("11連★5確定特別ガチャチケット"), "11连★5必出特别扭蛋券");
  assert.equal(ns.api.transform("11連★5確定特別ガチャチケット", false, false, false, "original"), "11連★5確定特別ガチャチケット");
  assert.equal(ns.api.translateGachaText("オモイデ種"), "回忆种子");

  assert.equal(Object.hasOwn(itemCatalog.materialEntries, "冒険への門出"), false);
  assert.equal(Object.hasOwn(itemCatalog.gardenItemEntries ?? {}, "ガルシンBGM①"), false);
  assert.equal(ns.api.getItemTranslation("冒険への門出"), "踏上冒险之旅");
  assert.equal(ns.api.transform("冒険への門出"), "踏上冒险之旅");
  assert.equal(ns.api.getItemTranslation("ガルシンBGM①"), "少女交响曲 BGM①");
  assert.equal(ns.api.transform("ガルシンBGM①", false, false, true), "少女交响曲 BGM①");

  assert.equal(Object.hasOwn(itemCatalog.materialEntries, "和風の鉢植え"), false);
  assert.equal(ns.api.getItemTranslation("和風の鉢植え"), "和风盆栽");
  assert.equal(ns.api.transform("和風の鉢植え", false, false, false), "和风盆栽");
  assert.equal(ns.api.transform("和風の鉢植え", false, false, true), "和风盆栽");

  assert.equal(Object.hasOwn(itemCatalog.gardenItemEntries ?? {}, "生命樹 赤のナーエ(庭園)"), false);
  assert.equal(ns.api.transform("生命樹 赤のナーエ(庭園)", false, false, true), "生命树 红色娜艾(庭园)");
  assert.match(
    ns.api.translateGardenConfirmation("<font color='#000000'>生命樹 赤のナーエ(庭園)を購入しますか？\n所持数 10 -> 5</font>"),
    /生命树 红色娜艾\(庭园\)/u
  );
}

{
  // Font coverage regressions across concatenated/wrapped templates, identical-spelling catalog entries,
  // battle stats, play log, world map, claim-all rewards, shared convertHtml styles, popups, and DOM dialogs.
  const shortageBody = [
    StringUtil.substitute(context.root.TEXT.GARDEN_SHOP_NAZUNA_SHORTAGE_ERROR, gardener),
    StringUtil.substitute(context.root.TEXT.GARDEN_SHOP_REQUIRE_POINT, gardener, "1"),
    StringUtil.substitute(context.root.TEXT.GARDEN_SHOP_POSSESSION_POINT, gardener, "0"),
  ].join("\n");
  const wrappedShortage = '<TEXTFORMAT LEFTMARGIN="5" RIGHTMARGIN="5" LEADING="-2"><P ALIGN="CENTER">'
    + '<FONT SIZE="20" LETTERSPACING="0" KERNING="0">'
    + `<font color='#000000'>${shortageBody}</font></FONT></P></TEXTFORMAT>`;
  assert.equal(ns.api.hasTemplateOutput(wrappedShortage), true);
  const convertedShortage = StringUtil.convertHtml(wrappedShortage, textStyle());
  assert.equal(convertedShortage.styles.default.fontFamily, ns.api.chineseFont);
  assert.equal(convertedShortage.styles.style_0.fontFamily, ns.api.chineseFont);
  const shortageLabel = new MultiStyleText(convertedShortage.text, convertedShortage.styles);
  shortageLabel.updateText(false);
  assert.equal(shortageLabel.drawnFont, ns.api.chineseFont);
  assert.equal(shortageLabel.drawnTagFont, ns.api.chineseFont);

  const seedShortage = [
    StringUtil.substitute(context.root.TEXT.GARDEN_SHOP_SEED_SHORTAGE_ERROR, "ガチャ種"),
    StringUtil.substitute(context.root.TEXT.GARDEN_SHOP_REQUIRE_POINT, "ガチャ種", "100"),
    StringUtil.substitute(context.root.TEXT.GARDEN_SHOP_POSSESSION_POINT, "ガチャ種", "20"),
  ].join("\n");
  const seedField = new PixiText(seedShortage);
  assert.equal(seedField.updateText(false), seedShortage);
  assert.equal(seedField.drawnStyle.fontFamily, ns.api.chineseFont);

  // Mixed concatenated template + Japanese tail still translates the Japanese tail and uses Noto Sans SC.
  const mixedTemplate = StringUtil.substitute(context.root.TEXT.GARDEN_SHOP_REQUIRE_POINT, gardener, "2") + "\n無効化";
  const mixedField = new PixiText(mixedTemplate);
  assert.equal(mixedField.updateText(false), "所需巧匠园丁委托书：2\n禁用");
  assert.equal(mixedField.drawnStyle.fontFamily, ns.api.chineseFont);

  // Curated material names in MasterCharacterList + MasterItemList are not blocked by otherEntityText, while uncurated items stay protected.
  const ampouleMaster = { MasterCharacterID: { value: 5030 }, Nickname: "霊獣 命のアンプルゥ・上", dressName: "" };
  const stellaBride = { MasterCharacterID: { value: 144427 }, Nickname: "ステラ", dressName: "ジューンブライド" };
  const uncuratedBride = { MasterCharacterID: { value: 999991 }, Nickname: "未収録キャラ", dressName: "ジューンブライド" };
  data.MasterCharacterList.DataList.push(ampouleMaster, stellaBride, uncuratedBride);
  data.MasterItemList.DataList.push(
    { strName: "霊獣 命のアンプルゥ・上", ItemCategoryID: 100 },
    { strName: "指輪オキタエール(金)", ItemCategoryID: 100 },
    { strName: "未収録素材", ItemCategoryID: 100 },
    { strName: "未収録専用装備", ItemCategoryID: 2, MasterEquipExclusiveValue: [999999] },
  );
  ns.state.masterSnapshot = undefined;
  ns.api.refreshMasterData(context.root);
  try {
    assert.equal(ns.api.otherEntityText.has("霊獣 命のアンプルゥ・上"), false);
    assert.equal(ns.api.otherEntityText.has("指輪オキタエール(金)"), false);
    assert.equal(ns.api.otherEntityText.has("未収録素材"), true);
    assert.equal(ns.api.otherEntityText.has("未収録専用装備"), true);
    for (const owners of [undefined, [], [NaN], ["", null, 0, -1, Infinity, 1.5]]) {
      assert.equal(ns.api.untranslatedExclusiveEquipment({ MasterEquipExclusiveValue: owners }), false);
    }
    for (const owners of [[999999], [NaN, "999999"], [999999, 0, NaN]]) {
      assert.equal(ns.api.untranslatedExclusiveEquipment({ MasterEquipExclusiveValue: owners }), true);
    }
    class EvolutionPreview {
      setBase() {
        const text = this._baseEquip.thisMasterItemData.MasterEquipDescription;
        this.field.text = text.slice(0, text.indexOf("※"));
      }
    }
    ns.api.installEquipmentStatusPanel({
      consts: { components: { equip_evolution_item: { EquipText: "text", EquipName: "name" } } },
      scenes: { SceneEquipmentEvolutionDialog: EvolutionPreview },
    });
    const preview = new EvolutionPreview();
    preview.field = new PixiText("");
    preview._beforeFlame = { getText: key => key === "text" ? preview.field : undefined };
    const knownEffect = "[自身]スキルダメージ上昇：25%";
    for (const [description, owner, expected] of [
      [knownEffect, NaN, knownEffect],
      [knownEffect, 999999, knownEffect.slice(0, -1)],
      ["未登録効果", NaN, "未登録効"],
      [knownEffect + "※注記", NaN, knownEffect],
    ]) {
      preview._baseEquip = { thisMasterItemData: { MasterEquipDescription: description, MasterEquipExclusiveValue: [owner] } };
      preview.setBase();
      assert.equal(preview.field.text, expected);
    }

    const ampouleStored = substitute("STORAGE_CHARA_STRENGTH_DIALOG_NUMBERCHANGE", "霊獣 命のアンプルゥ・上", 1, "霊獣 命のアンプルゥ・上", 602, 601);
    assert.match(ampouleStored, /要使用灵兽 命之安瓿·上/u);
    assert.match(ampouleStored, /灵兽 命之安瓿·上 持有量　602 → <font color='#ff0000'>601<\/font>/u);
    const equipMatStored = substitute("STORAGE_CHARA_STRENGTH_DIALOG_NUMBERCHANGE", "指輪オキタエール(金)", 2, "指輪オキタエール(金)", 10, 8);
    assert.match(equipMatStored, /要使用戒指强化灵（金）/u);
    assert.match(equipMatStored, /戒指强化灵（金） 持有量　10 → <font color='#ff0000'>8<\/font>/u);
    const uncuratedStored = substitute("STORAGE_CHARA_STRENGTH_DIALOG_NUMBERCHANGE", "未収録素材", 1, "未収録素材", 5, 4);
    assert.match(uncuratedStored, /要使用未収録素材/u);

    // SceneDialogSynthesisMaterialSelect: curated character translates Name1 + 「dressName」, uncurated keeps both original, and SkillLevel aligns with EquipmentSlot.
    class SynthMaterialDialog {
      constructor(baseMaster) {
        this._base = { Master: baseMaster };
        this._fields = {
          Name1: new PixiText(""),
          Name2: new PixiText(""),
          SkillLevel: new PixiText(""),
        };
        this._layoutParts = { getText: (key) => this._fields[key] };
      }
      setStatusText() {
        this._fields.Name1.text = this._base.Master.Nickname;
        this._fields.Name2.text = this._base.Master.dressName ? `「${this._base.Master.dressName}」` : "";
        this._fields.SkillLevel.text = "スキルレベル　Lv.5/5";
      }
    }
    ns.api.installConfirmationTextBounds({
      scenes: { SceneDialogSynthesisMaterialSelect: SynthMaterialDialog },
      consts: { components: { dialog_synthesis_material_select: { Name1: "Name1", Name2: "Name2", SkillLevel: "SkillLevel" } } },
    });
    const curatedDlg = new SynthMaterialDialog(stellaBride);
    curatedDlg.setStatusText();
    assert.equal(curatedDlg._fields.Name1.updateText(false), "百可花");
    assert.equal(curatedDlg._fields.Name2.updateText(false), "「六月新娘」");
    assert.equal(curatedDlg._fields.SkillLevel.updateText(false), "技能等级　　　Lv.5/5");

    const uncuratedDlg = new SynthMaterialDialog(uncuratedBride);
    uncuratedDlg.setStatusText();
    assert.equal(uncuratedDlg._fields.Name1.updateText(false), "未収録キャラ");
    assert.equal(uncuratedDlg._fields.Name2.updateText(false), "「ジューンブライド」");
  } finally {
    data.MasterCharacterList.DataList.splice(-3, 3);
    data.MasterItemList.DataList.splice(-4, 4);
    ns.state.masterSnapshot = undefined;
    ns.api.refreshMasterData(context.root);
  }

  // Empty-replacement dynamic templates (player-name-only) must not pollute template block matching.
  templateFixture.GIGANTIC_PEST_LOG_JOIN_LINE_1("未収録団長");
  const unrelatedPlayer = new PixiText("未収録団長");
  unrelatedPlayer.updateText(false);
  assert.equal(unrelatedPlayer.drawnStyle.fontFamily, "migmix1M");

  // Unchanged catalog entries, kana and placeholders retain the original style.
  for (const sameChinese of ["属性", "打属性", "好感度", "特殊回避", "月光石", "追悼", "浴衣", "忘我幽谷"]) {
    const field = new PixiText(sameChinese);
    assert.equal(field.updateText(false), sameChinese);
    assert.equal(field.drawnStyle, field.style, sameChinese);
  }
  for (const nonChinese of ["あいうえおかきくけこ", "を", "あ行", "？？？", "未収録の説明"]) {
    const field = new PixiText(nonChinese);
    assert.equal(field.updateText(false), nonChinese);
    assert.equal(field.drawnStyle.fontFamily, "migmix1M", nonChinese);
  }

  // AutoCenteringText only switches fonts for translated templates.
  for (const sample of [seedShortage, "属性"]) {
    const autoField = new AutoCenteringText(sample);
    autoField.autoFitFontSize();
    assert.equal(autoField.layoutFont, sample === seedShortage ? ns.api.chineseFont : "migmix1M", sample);
  }

  // Shared style passed to convertHtml for multiple plain texts keeps Noto Sans SC for both.
  const sharedStyle = textStyle();
  const convA = StringUtil.convertHtml("無効化", sharedStyle);
  const convB = StringUtil.convertHtml("報酬", sharedStyle);
  const fieldA = new PixiText(convA.text, sharedStyle);
  const fieldB = new PixiText(convB.text, sharedStyle);
  fieldA.updateText(false);
  fieldB.updateText(false);
  assert.equal(fieldA.drawnStyle.fontFamily, ns.api.chineseFont);
  assert.equal(fieldB.drawnStyle.fontFamily, ns.api.chineseFont);

  // Battle stat identical-spelling entries ("特殊回避", "打属性") retain native fonts.
  class BattleStatIdentical {
    addAbilityText(_target, _id, _isBuff, _icon, label, prefix, suffix, _calc, attribute) {
      return StringUtil.convertHtml("   <font color='#00B0F0'>" + attribute + "</font>" + label +
        "<font color='#00B0F0'>" + prefix + "10" + suffix + "</font>", textStyle());
    }
  }
  ns.api.installBattleText({ scenedata: { SceneBattle: { StatusBattleDialogItem: BattleStatIdentical } } });
  const identicalStat = new BattleStatIdentical().addAbilityText({}, 1, true, 2, "特殊回避", "+", "", null, "打属性");
  assert.equal(identicalStat.styles.default.fontFamily, "migmix1M");
  assert.equal(identicalStat.styles.style_0.fontFamily, "migmix1M");

  // Whale cruiser identical-spelling entries ("打属性", "第1章") remain native.
  assert.equal(ns.api.translateWhaleTextDetailed("打属性").localized, false);
  assert.equal(ns.api.translateWhaleTextDetailed("第1章").localized, false);
  assert.equal(ns.api.translateWhaleTextDetailed("未収録の説明").localized, false);

  // World map identical-spelling location ("白百合街道") retains native fonts.
  const whiteLily = new MapLayer().addCenterAlignedText("白百合街道");
  whiteLily.updateText(false);
  assert.equal(whiteLily.drawnStyle.fontFamily, "migmix1M");

  // Claim-all identical-spelling material reward ("月光石 × 10") retains native fonts.
  data.MasterItemList.DataList.push({ strName: "月光石", ItemCategoryID: 7 });
  const identicalClaim = new ClaimAllDialog(["月光石 × 10"]);
  identicalClaim.initialList();
  assert.equal(identicalClaim.list.rows[0].create(true).label.textStyles.default.fontFamily, "migmix1M");
  data.MasterItemList.DataList.pop();

  // PlayLogWindow with translated template output uses the Chinese font.
  const goldLog = templateFixture.STAGE_LOG_ADD_GOLD(50);
  const logField = new PixiText(goldLog + "\n");
  ns.api.markScopedText(logField, (text) => text.split("\n").map(ns.api.translateRichSource).join("\n"),
    undefined, undefined, undefined, (text) => ns.api.hasTemplateOutput(text));
  logField.updateText(false);
  assert.equal(logField.drawnStyle.fontFamily, ns.api.chineseFont);

  // CommonMiniPopup and DOM dialogs distinguish translated templates from unchanged entries.
  mini.setContent(seedShortage);
  mini.content.updateText(false);
  assert.equal(mini.content.drawnStyle.fontFamily, ns.api.chineseFont);
  mini.setContent("属性");
  mini.content.updateText(false);
  assert.equal(mini.content.drawnStyle.fontFamily, "migmix1M");

  domDialog._overlayElement = null;
  domDialog.open(seedShortage, callback);
  assert.equal(domDialog._overlayElement.querySelector().style.fontFamily, ns.api.chineseFont);
  assert.notEqual(modal.createInfotmationElement("url", "属性", callback).querySelector().style.fontFamily, ns.api.chineseFont);
  captionInput.setInputText(0, 0, 80, 20, callback, "無効化", "属性");
  assert.notEqual(captionInput.spanElement.style.fontFamily, ns.api.chineseFont);
}

// Phase 3: ItemMiniPopup hover context, exclusive equipment protection, and scoped Tsutsuji aliases.
{
  const itemsById = new Map([
    [2, { iMasterItemID: 2, strName: "華霊石", Description: "ガチャやスタミナ回復などで使用するアイテムです", ItemCategoryID: { description: "" } }],
    [109937, { iMasterItemID: 109937, strName: "指輪オキタエール(銅)", Description: "未収録の強化説明", ItemCategoryID: { description: "" } }],
    [234201, { iMasterItemID: 234201, strName: "ツツジ(新人)の技花", Description: "", ItemCategoryID: { description: "" } }],
    [234202, { iMasterItemID: 234202, strName: "ツツジ(新人)の装花", Description: "", ItemCategoryID: { description: "" } }],
    [360871, { iMasterItemID: 360871, strName: "無言の愛の耳飾り", Description: "", ItemCategoryID: { description: "キャラクターに装備できます" }, MasterEquipExclusiveValue: [999991] }],
    [391728, { iMasterItemID: 391728, strName: "卒業証書の指輪", Description: "", ItemCategoryID: { description: "キャラクターに装備できます" }, MasterEquipExclusiveValue: [Number.NaN] }],
    [999992, { iMasterItemID: 999992, strName: "未収録アイテム", Description: "キャラクターに装備できます", ItemCategoryID: { description: "" } }],
  ]);
  class MiniPopupFixture {
    constructor() {
      this._isLayoutComplete = true;
      this._defaultHeight = 50;
      this.content = new PixiText("");
      this.window = { width: 100, height: 50 };
    }
    setContent(source) {
      this.content.text = source;
      this.content.updateText(false);
      return source;
    }
  }
  class ItemMiniPopupFixture {
    constructor() {
      this.itemPopup = new MiniPopupFixture();
    }
    onMouseOverEvent(event) {
      const item = itemsById.get(Number(event?.currentTarget?.name));
      if (!item) return;
      const desc = item.Description || item.ItemCategoryID.description;
      this.itemPopup.setContent(item.strName + "  所持数:" + (event.count ?? 0) + "\n" + desc);
    }
  }
  class PresentBoxFixture {
    onLayouterComplete() {
      this._itemPopup = new MiniPopupFixture();
      ns.ensureMeta(this._itemPopup).ownerLayout = "present_box";
      this._listView = { eventIconMouseOver: { dispatch: event => this._itemPopup.setContent(event.source) } };
    }
  }
  ns.api.installPopups({
    scenes: { ScenePresentBox: PresentBoxFixture },
    display: { ItemMiniPopup: ItemMiniPopupFixture },
    scenedata: { CommonMiniPopup: MiniPopupFixture },
    masterdata: { MasterData: { Instance: { MasterItemList: { Get: id => itemsById.get(id) } } } },
    consts: { layouts: { present_box: "present_box" } },
  });
  const box = new PresentBoxFixture();
  box.onLayouterComplete();
  const source = ns.api.presentItemSource(itemsById.get(391728));
  const show = id => box._listView.eventIconMouseOver.dispatch({
    source, valueAny: { listParameter: { iconTextureMasterItemID: id } },
  });
  itemsById.set(999990, { ...itemsById.get(391728), MasterEquipExclusiveValue: [999991] });
  ns.api.exclusivePresentSources.add(source);
  try {
    assert.equal(show(999990), source);
    assert.equal(show(391728), "毕业证书戒指\n角色可装备。");
    assert.equal(show(2), source);
    assert.equal(box._itemPopup.setContent(source), source);
    assert.equal(ns.getMeta(box._itemPopup).presentItemId, undefined);
  } finally {
    ns.api.exclusivePresentSources.delete(source);
  }
  const hover = new ItemMiniPopupFixture();
  hover.onMouseOverEvent({ currentTarget: { name: "2" }, count: "13,800" });
  assert.equal(hover.itemPopup.content.text, "华灵石  持有量:13,800\n用于扭蛋、体力恢复等。");
  assert.equal(hover.itemPopup.content.drawnStyle.fontFamily, ns.api.chineseFont);
  assert.equal(ns.api.rewardPopupTranslations.get(hover.itemPopup), undefined);

  hover.onMouseOverEvent({ currentTarget: { name: "109937" }, count: "5" });
  assert.equal(hover.itemPopup.content.text, "戒指强化灵（铜）  持有量:5\n未収録の強化説明");

  hover.onMouseOverEvent({ currentTarget: { name: "391728" }, count: "0" });
  assert.equal(hover.itemPopup.content.text, "毕业证书戒指  持有量:0\n角色可装备。");

  // Untranslated exclusive equipment keeps both its original name and shared description.
  hover.onMouseOverEvent({ currentTarget: { name: "360871" }, count: "1" });
  assert.equal(hover.itemPopup.content.text, "無言の愛の耳飾り  持有量:1\nキャラクターに装備できます");

  // Untranslated item also keeps its original name and shared description.
  hover.onMouseOverEvent({ currentTarget: { name: "999992" }, count: "2" });
  assert.equal(hover.itemPopup.content.text, "未収録アイテム  持有量:2\nキャラクターに装備できます");

  // Switching back to a plain untranslated string restores the native font.
  hover.itemPopup.setContent("未収録の単体テキスト");
  assert.equal(hover.itemPopup.content.text, "未収録の単体テキスト");
  assert.equal(hover.itemPopup.content.drawnStyle.fontFamily, "migmix1M");

  // Scoped Tsutsuji reissue aliases only apply to confirmed IDs + master names.
  const aliasText = {
    EXCHANGE_MESSAGE_CONFIRM2: "<FONT SIZE=\"20\">　<br /></FONT><TEXTFORMAT LEFTMARGIN=\"5\" RIGHTMARGIN=\"5\" LEADING=\"-2\" EMBEDFONTS=\"0\"><P ALIGN=\"CENTER\"><FONT SIZE=\"20\" LETTERSPACING=\"0\" KERNING=\"0\" EMBEDFONTS=\"0\">{0}を{1}消費して<br>{2}を {3} 交換しますか？<br><br><br><br>{4}所持数 {5} -> {6}</P></TEXTFORMAT>",
    EXCHANGE_MESSAGE_EXCHANGE_COMPLETE2: "<FONT SIZE=\"20\">　<br /></FONT><TEXTFORMAT LEFTMARGIN=\"5\" RIGHTMARGIN=\"5\" LEADING=\"4\" EMBEDFONTS=\"0\"><FONT SIZE=\"20\" LETTERSPACING=\"0\" KERNING=\"0\" EMBEDFONTS=\"0\">{0}を{1}交換しました<br>プレゼントボックスよりお受け取りください</P></TEXTFORMAT>",
  };
  const aliasUtil = { substitute: (source, ...args) => source.replace(/\{(\d+)\}/gu, (_, i) => args[i]) };
  class ExchangeFixture {
    setNormalExchangeDialog(_dialog, data) {
      return aliasUtil.substitute(aliasText.EXCHANGE_MESSAGE_CONFIRM2, "華霊石", red + "10</font>", data.name, red + "1</font>", "華霊石", "20", red + "10</font>");
    }
    confirmationDialog(list) {
      return aliasUtil.substitute(aliasText.EXCHANGE_MESSAGE_EXCHANGE_COMPLETE2, list[0].name, red + "1</font>");
    }
  }
  class QuantityDialogFixture {
    constructor(data) { this._exchangeData = data; }
    updateMessage(qty) {
      return aliasUtil.substitute(aliasText.EXCHANGE_MESSAGE_CONFIRM2, "華霊石", red + (10 * qty) + "</font>", this._exchangeData.name, red + qty + "</font>", "華霊石", "50", red + (50 - 10 * qty) + "</font>");
    }
  }
  ns.api.installRichItemMessages(aliasUtil, aliasText, {
    scenedata: { SceneExchange: { Exchange: ExchangeFixture } },
    scenes: { SceneNumberChangeDialogItemExchange: QuantityDialogFixture },
  });
  const ex = new ExchangeFixture();
  for (const [itemId, shortName, masterName, expectedCn] of [
    [234201, "ツツジの技花", "ツツジ(新人)の技花", "杜鹃(新人)的技花"],
    [234202, "ツツジの装花", "ツツジ(新人)の装花", "杜鹃(新人)的装花"],
  ]) {
    const row = { exchangeItemId: itemId, name: shortName, exchangeItemMasterData: { strName: masterName } };
    const confirmNative = ex.setNormalExchangeDialog({}, row);
    assert.equal(row.name, shortName);
    assert.ok(ns.api.translateRichSource(confirmNative).includes("兑换" + expectedCn + " " + red + "1</font> 吗？"));
    const qtyNative = new QuantityDialogFixture(row).updateMessage(3);
    assert.ok(ns.api.translateRichSource(qtyNative).includes("兑换" + expectedCn + " " + red + "3</font> 吗？"));
    const completeNative = ex.confirmationDialog([row]);
    assert.ok(ns.api.translateRichSource(completeNative).includes("已兑换" + expectedCn + " " + red + "1</font>"));
  }
  // Same short name with a different ID or master name must NOT be mapped to (新人);
  // it resolves to regular Tsutsuji ("杜鹃的技花"), never "杜鹃(新人)的技花".
  for (const badRow of [
    { exchangeItemId: 999201, name: "ツツジの技花", exchangeItemMasterData: { strName: "ツツジの技花" } },
    { exchangeItemId: 234201, name: "ツツジの技花", exchangeItemMasterData: { strName: "ツツジ(クリスマス)の技花" } },
  ]) {
    const badConfirm = ex.setNormalExchangeDialog({}, badRow);
    assert.ok(ns.api.translateRichSource(badConfirm).includes("兑换杜鹃的技花 "));
    assert.ok(!ns.api.translateRichSource(badConfirm).includes("新人"));
    const badComplete = ex.confirmationDialog([badRow]);
    assert.ok(ns.api.translateRichSource(badComplete).includes("已兑换杜鹃的技花 "));
    assert.ok(!ns.api.translateRichSource(badComplete).includes("新人"));
  }
  // Unlocalized character with ツツジ in name remains original.
  assert.equal(ns.api.transform("シズ(ドウダンツツジ)の技花"), "シズ(ドウダンツツジ)の技花");
  assert.equal(ns.api.transform("シズ(ドウダンツツジ)の装花"), "シズ(ドウダンツツジ)の装花");
}

// Phase 5 & 6: dynamic template parameter protection boundary, duplicate-source fallback,
// rich colors, repeated/empty parameters, and newly covered live templates.
{
  const p5Text = {
    EXCHANGE_FORMAT_COUNT: "あと{0}回",
    BREED_NEXT_LEVEL_REWARD_COUNT: "あと{0}回",
    USER_RETRY_ITEMPACK_PAYMENT_ITEM: "　{0}の購入処理が\n正常に終了していなかったため\n{0}の購入を反映しました",
    USER_RESTORE_PAYMENT_ITEM_BUY: "華霊石（有償）{0}個の購入処理が\n正常に終了していなかったため\n華霊石（有償）{1}個の購入を反映しました",
    USER_RESTORE_PAYMENT_ITEM_FREE: "華霊石（無償）{0}個の購入処理が\n正常に終了していなかったため\n華霊石（無償）{1}個の購入を反映しました",
    MONTHLY_LOGIN_BONUS_REPLENISHMENT_COUNT: "今月あと{0}回\n\n\n\n\n\n華霊石所持数<font color='#ff0000'> {1} </font> -> <font color='#ff0000'> {2} </font>",
    RESTRICTIONS_COUNTRY_STAGE_TEXT: "<FONT SIZE=\"18\" COLOR=\"#{0}\" >{1}所属</FONT><FONT COLOR=\"#ffffff\">の花騎士は</FONT><FONT COLOR=\"#ff4040\" >攻撃力UP</FONT>\n<FONT COLOR=\"#ffffff\">自分の編成内の人数分の</FONT><FONT COLOR=\"#40ff40\" >絆水晶</FONT><FONT COLOR=\"#ffffff\">獲得！</FONT>",
    NUMBER_CHANGE_STAGE_OPEN_MANYU_DIALOG_ADD_TEXT: stage => "※" + stage + "では強化霊マニュ100才、強化霊マニュ20才×2を獲得できます<br>",
    NUMBER_CHANGE_STAGE_OPEN_OKT_DIALOG_ADD_TEXT: stage => "※" + stage + "ではオキタエール(金)、オキタエール(銅)×2を獲得できます<br>",
    MISSION_FINISH_MESSAGE_FRIEND: name => "<TEXTFORMAT LEFTMARGIN=\"5\" RIGHTMARGIN=\"5\" LEADING=\"-2\"><P ALIGN=\"CENTER\"><FONT SIZE=\"20\" LETTERSPACING=\"0\" KERNING=\"0\">『" + name + "』の達成<br>おめでとうございます<br><FONT SIZE=\"20\" LETTERSPACING=\"0\" KERNING=\"0\"  COLOR=\"#ff0000\" >戦友数の上限が1枠追加されました<br /></FONT>その他の報酬はプレゼントボックスよりお受け取りください</FONT></P></TEXTFORMAT>",
    EVENT_PAGE_CONFIRM_OPEN_ENCOUNTER_STAGE_MESSAGE: (item, cost, owned, target) => item + "を" + cost + "消費して\n" + target + "を召喚しますか？\n" + item + "　所持数 " + owned + " -> " + (owned - cost),
    EVENT_PAGE_CONFIRM_SUMMON_HIGH_RANK_RAID_MESSAGE: (item, cost, owned, target) =>
      "<TEXTFORMAT LEFTMARGIN=\"5\" RIGHTMARGIN=\"5\" LEADING=\"-2\"><P ALIGN=\"CENTER\"><FONT SIZE=\"20\"LETTERSPACING=\"0\" KERNING=\"0\"><font color='#FF0000'>このレイドボスはかなりの強敵です!!</font></FONT></P></TEXTFORMAT>"
      + "<TEXTFORMAT LEFTMARGIN=\"5\" RIGHTMARGIN=\"5\" LEADING=\"-2\"><P ALIGN=\"CENTER\"><FONT SIZE=\"20\"LETTERSPACING=\"0\" KERNING=\"0\"><font color='#392622'>"
      + item + "を" + cost + "消費して\n" + target + "を召喚しますか？\n" + item + "　所持数 " + owned + " -> " + (owned - cost)
      + "</font></FONT></P></TEXTFORMAT>",
    NUMBER_CHANGE_RAID_POINT_SELECT_DIALOG: (have, use) => "<FONT SIZE=\"20\"></FONT><TEXTFORMAT LEFTMARGIN=\"5\" RIGHTMARGIN=\"5\" LEADING=\"-2\" EMBEDFONTS=\"0\"><P ALIGN=\"CENTER\"><FONT SIZE=\"20\" LETTERSPACING=\"0\" KERNING=\"0\" EMBEDFONTS=\"0\">レイドポイントを「<FONT SIZE=\"20\" LETTERSPACING=\"0\" KERNING=\"0\"  COLOR=\"#ff0000\" >" + use + "</FONT>」消費して<br>「宵闇の眷属」に挑戦しますか？<TEXTFORMAT LEADING=\"-9\"><br><br><br><br><br></font><TEXTFORMAT LEADING=\"12\">レイドポイント " + have + " -> <FONT SIZE=\"20\" LETTERSPACING=\"0\" KERNING=\"0\"  COLOR=\"#ff0000\" >" + (have - use) + "</FONT><TEXTFORMAT LEADING=\"2\"><br><br>※1度の消費は6までとなります<br><FONT SIZE=\"20\" LETTERSPACING=\"0\" KERNING=\"0\"  COLOR=\"#ff0000\" >※ポイント消費分の倍率の報酬を獲得することができます<br>※消費ポイントによって攻撃倍率は影響はしません</FONT></P></TEXTFORMAT>",
    USE_STAMINA_RECOVER_ITEM_CHARGE_MONEY: "華霊石を {0} 個消費してスタミナを {1} 回復します",
    USE_STAMINA_RECOVER_ITEM_HALF_ITEM: "スタミナ回復蜜を {0} 個消費してスタミナを {1} 回復します",
    SHOP_BREAKDOWN_MESSAGE: "（有償 {0}個+無償 {1}個）",
    EQUIPMENT_REFINE_SIDE_MATERIAL_DESCRIPTION: "{0},+1～+10の\nいずれかが{1}個必要です",
    EQUIPMENT_REFINE_SIDE_MATERIAL_WARNING: "※精製が可能な装備品\n・LV1\n・ロックされていない\n・装備されていない",
    CHARACTER_REFINE_ITEM_DESCRIPTION_EVOLUTION_100: "進化合成専用、\n{0}、★4以上で必要",
    CHARACTER_REFINE_ITEM_DESCRIPTION_EVOLUTION_20: "進化合成専用、\n{0}、★5以下で必要",
    CHARACTER_REFINE_ITEM_DESCRIPTION_EVOLUTION_5: "進化合成専用、\n{0}、★3以下で必要",
    EXCHANGE_FORMAT_NEED_ITEM: "必要数:{0}",
    EXCHANGE_FORMAT_TIME_LIMIT: "交換期限:{0}",
    EXCHANGE_FORMAT_POSSESSION_POINT: "所持 {0}:{1}",
    ITEM_AMOUNT: "所持数　{0}",
    SUGOROKU_ITEM_COST: "1回 {0}消費",
    NAZUPON_DICE_CONTINUE_PRESENT_ITEM_TEXT: "ナズポンから{0}が連続で排出されたので、\n「{1}」をお送りいたします！\n{2}を使ってマスを進めましょう！",
    BREED_GARDEN_ITEM_TEXT: "{0}メンテナンス終了後に配布予定です。",
    BOX_GACHA_REWARD_CAUTION_TEXT: "※内容確認画面を閉じた際にはラインナップ{0}が設定されます",
    TURN_ITEM_NUM_TEXT: "{0}個",
    LOGIN_BONUS_CONTINUE: "{0}団長様！\n{1}日継続ログインボーナスです♪",
    KNIGHT_PARTY_AUTO_EDIT_MESSAGE: "{0}を変更しました\n総合力 {1}⇒{2}",
  };
  const p5Util = { substitute: (source, ...args) => source.replace(/\{(\d+)\}/gu, (_, i) => args[i] ?? "") };
  function MockExchangeData(limit, used) { this._exchangeLimitCount = limit; this._exchangedCount = used; }
  Object.defineProperty(MockExchangeData.prototype, "exchangeNumberOfTimesLimitedString", {
    configurable: true,
    enumerable: true,
    get() { return p5Util.substitute(p5Text.EXCHANGE_FORMAT_COUNT, String(this._exchangeLimitCount - this._exchangedCount)); },
  });
  function MockBreedLayer() { this.last = ""; }
  MockBreedLayer.prototype.update = function (n) { this.last = p5Util.substitute(p5Text.BREED_NEXT_LEVEL_REWARD_COUNT, String(n)); return this.last; };
  ns.api.installTextTemplates({
    TEXT: p5Text,
    util: { StringUtil: p5Util },
    scenedata: {
      SceneExchange: { ExchangeData: MockExchangeData },
      SceneEventPage: { BreedLayer: MockBreedLayer },
    },
  });

  // Stage 10: isolated literal slot prevents string "1"/"2" from colliding with fixed 100才/20才×2.
  assert.equal(p5Text.NUMBER_CHANGE_STAGE_OPEN_MANYU_DIALOG_ADD_TEXT(1), "※1可获得强化灵玛纽100岁、强化灵玛纽20岁×2<br>");
  assert.equal(p5Text.NUMBER_CHANGE_STAGE_OPEN_MANYU_DIALOG_ADD_TEXT(2), "※2可获得强化灵玛纽100岁、强化灵玛纽20岁×2<br>");
  assert.equal(p5Text.NUMBER_CHANGE_STAGE_OPEN_MANYU_DIALOG_ADD_TEXT("初級"), "※初級可获得强化灵玛纽100岁、强化灵玛纽20岁×2<br>");
  assert.equal(p5Text.NUMBER_CHANGE_STAGE_OPEN_MANYU_DIALOG_ADD_TEXT("1"), "※1可获得强化灵玛纽100岁、强化灵玛纽20岁×2<br>");
  assert.equal(p5Text.NUMBER_CHANGE_STAGE_OPEN_MANYU_DIALOG_ADD_TEXT("2"), "※2可获得强化灵玛纽100岁、强化灵玛纽20岁×2<br>");
  assert.equal(p5Text.NUMBER_CHANGE_STAGE_OPEN_MANYU_DIALOG_ADD_TEXT(""), "※可获得强化灵玛纽100岁、强化灵玛纽20岁×2<br>");
  assert.equal(p5Text.NUMBER_CHANGE_STAGE_OPEN_OKT_DIALOG_ADD_TEXT("2"), "※2可获得装备强化灵（金）及装备强化灵（铜）×2<br>");

  // Stage 10: duplicate-source "あと{0}回" requires explicit context; no-context stays original.
  const countRaw = p5Util.substitute(p5Text.EXCHANGE_FORMAT_COUNT, "3");
  assert.equal(countRaw, "あと3回");
  assert.equal(ns.api.transform(countRaw), "剩余 3 次");
  assert.equal(new MockExchangeData(5, 2).exchangeNumberOfTimesLimitedString, "剩余3次");
  assert.equal(new MockBreedLayer().update(5), "还需5次");

  // Stage 10: migrated 16 standard templates, typed arguments, protection & edge cases.
  assert.equal(p5Util.substitute(p5Text.USE_STAMINA_RECOVER_ITEM_CHARGE_MONEY, "   1", " 100"), "消耗    1 个华灵石，恢复  100 点体力");
  assert.equal(p5Util.substitute(p5Text.USE_STAMINA_RECOVER_ITEM_CHARGE_MONEY, "   0", "   0"), "消耗    0 个华灵石，恢复    0 点体力");
  assert.equal(p5Util.substitute(p5Text.USE_STAMINA_RECOVER_ITEM_HALF_ITEM, "  2", " 120"), "消耗   2 个体力回复蜜，恢复  120 点体力");
  assert.equal(p5Util.substitute(p5Text.SHOP_BREAKDOWN_MESSAGE, "500", "250"), "（付费 500个+免费 250个）");
  assert.equal(p5Util.substitute(p5Text.SHOP_BREAKDOWN_MESSAGE, 0, 0), "（付费 0个+免费 0个）");
  const eqSide = p5Util.substitute(p5Text.EQUIPMENT_REFINE_SIDE_MATERIAL_DESCRIPTION, "力の指輪", "5");
  assert.equal(eqSide, "力量戒指或其+1～+10\n任选一种需要5个");
  assert.equal(ns.api.transform(eqSide), eqSide);
  const eqSideWithWarn = ns.api.transform(eqSide + "\n\n" + p5Text.EQUIPMENT_REFINE_SIDE_MATERIAL_WARNING);
  assert.equal(eqSideWithWarn, "力量戒指或其+1～+10\n任选一种需要5个\n\n※可精炼的装备需满足：\n・Lv.1\n・未锁定\n・未装备");
  const uncuratedEquip = "未収録の専用耳飾り";
  ns.api.otherEntityText.add(uncuratedEquip);
  assert.equal(p5Util.substitute(p5Text.EQUIPMENT_REFINE_SIDE_MATERIAL_DESCRIPTION, uncuratedEquip, "3"), "未収録の専用耳飾り或其+1～+10\n任选一种需要3个");
  ns.api.otherEntityText.delete(uncuratedEquip);
  assert.equal(p5Util.substitute(p5Text.CHARACTER_REFINE_ITEM_DESCRIPTION_EVOLUTION_100, "斬属性"), "进化合成专用，\n斩属性、★4以上需要");
  assert.equal(p5Util.substitute(p5Text.CHARACTER_REFINE_ITEM_DESCRIPTION_EVOLUTION_20, "打属性"), "进化合成专用，\n打属性、★5以下需要");
  assert.equal(p5Util.substitute(p5Text.CHARACTER_REFINE_ITEM_DESCRIPTION_EVOLUTION_5, "魔属性"), "进化合成专用，\n魔属性、★3以下需要");
  assert.equal(p5Util.substitute(p5Text.EXCHANGE_FORMAT_NEED_ITEM, "100"), "所需数量:100");
  assert.equal(p5Util.substitute(p5Text.EXCHANGE_FORMAT_TIME_LIMIT, "無期限"), "兑换期限:无期限");
  assert.equal(p5Util.substitute(p5Text.EXCHANGE_FORMAT_TIME_LIMIT, "2026/12/31 23:59:59まで"), "兑换期限:2026/12/31 23:59:59截止");
  assert.equal(p5Util.substitute(p5Text.EXCHANGE_FORMAT_TIME_LIMIT, "12/31メンテナンスまで"), "兑换期限:截至12/31维护前");
  assert.equal(p5Util.substitute(p5Text.EXCHANGE_FORMAT_TIME_LIMIT, ""), "兑换期限:");
  assert.equal(p5Util.substitute(p5Text.EXCHANGE_FORMAT_POSSESSION_POINT, "生命の結晶", "1234"), "持有 生命结晶:1234");
  assert.equal(p5Util.substitute(p5Text.ITEM_AMOUNT, "99"), "持有量　99");
  assert.equal(p5Util.substitute(p5Text.ITEM_AMOUNT, 0), "持有量　0");
  assert.equal(p5Util.substitute(p5Text.ITEM_AMOUNT, ""), "持有量　");
  assert.equal(p5Util.substitute(p5Text.ITEM_AMOUNT, null), "持有量　null");
  assert.equal(p5Util.substitute(p5Text.SUGOROKU_ITEM_COST, "20"), "1次消耗 20");
  assert.equal(p5Util.substitute(p5Text.NAZUPON_DICE_CONTINUE_PRESENT_ITEM_TEXT, "1", "精霊の毛玉", "精霊の毛玉"), "荠菜扭蛋连续抽出1，\n特此送上「精灵毛球」！\n使用精灵毛球继续前进吧！");
  assert.equal(p5Util.substitute(p5Text.NAZUPON_DICE_CONTINUE_PRESENT_ITEM_TEXT.replace("ナズポン", "パディポン"), "1", "精霊の毛玉", "精霊の毛玉"), "パディポン连续抽出1，\n特此送上「精灵毛球」！\n使用精灵毛球继续前进吧！");
  assert.equal(p5Util.substitute(p5Text.BREED_GARDEN_ITEM_TEXT, "5/11"), "预计于5/11维护结束后发放。");
  assert.equal(p5Util.substitute(p5Text.BOX_GACHA_REWARD_CAUTION_TEXT, "3"), "※关闭内容预览后，将设定为奖池3");
  assert.equal(p5Util.substitute(p5Text.TURN_ITEM_NUM_TEXT, "50"), "50个");
  assert.equal(p5Util.substitute("未知のテンプレート{0}", "華霊石"), "未知のテンプレート華霊石");
  assert.equal(p5Util.substitute(p5Text.LOGIN_BONUS_CONTINUE, "団長{0}$&$1華霊石", "7"), "団長{0}$&$1華霊石团长！\n这是连续登录7天的奖励♪");
  assert.equal(p5Util.substitute(p5Text.KNIGHT_PARTY_AUTO_EDIT_MESSAGE, "華霊石{1}$&隊", "10000", "20000"), "已更改華霊石{1}$&隊\n综合战力 10000⇒20000");

  // Repeated parameter + empty parameter safety.
  assert.equal(p5Util.substitute(p5Text.USER_RETRY_ITEMPACK_PAYMENT_ITEM, "初心者パック"), "购买新手礼包的处理未正常结束，\n已补发您购买的新手礼包。");
  assert.equal(p5Util.substitute(p5Text.USER_RETRY_ITEMPACK_PAYMENT_ITEM, ""), "购买的处理未正常结束，\n已补发您购买的。");

  // Newly covered live static templates.
  assert.equal(p5Util.substitute(p5Text.USER_RESTORE_PAYMENT_ITEM_BUY, "30", "30"), "购买付费华灵石30个的处理未正常结束，\n已补发您购买的付费华灵石30个。");
  assert.equal(p5Util.substitute(p5Text.USER_RESTORE_PAYMENT_ITEM_FREE, "10", "10"), "购买免费华灵石10个的处理未正常结束，\n已补发您购买的免费华灵石10个。");
  const monthlyCount = p5Util.substitute(p5Text.MONTHLY_LOGIN_BONUS_REPLENISHMENT_COUNT, "3", "100", "80");
  assert.equal(monthlyCount, "本月剩余3次\n\n\n\n\n\n华灵石持有量<font color='#ff0000'> 100 </font> → <font color='#ff0000'> 80 </font>");
  assert.ok(ns.api.sameTags(monthlyCount, p5Text.MONTHLY_LOGIN_BONUS_REPLENISHMENT_COUNT));
  const monthlyCombined = ns.api.translateRichSource("補充する累積日数を選択してください\r\n" + monthlyCount);
  assert.ok(monthlyCombined.startsWith("请选择要补签的累计天数\n本月剩余3次"), monthlyCombined);
  assert.ok(monthlyCombined.includes("<font color='#ff0000'> 100 </font> → <font color='#ff0000'> 80 </font>"), monthlyCombined);

  const countryStage = p5Util.substitute(p5Text.RESTRICTIONS_COUNTRY_STAGE_TEXT, "ff6699", "ブロッサムヒル");
  assert.equal(countryStage, "<FONT SIZE=\"18\" COLOR=\"#ff6699\" >茂盛之丘所属</FONT><FONT COLOR=\"#ffffff\">的花骑士</FONT><FONT COLOR=\"#ff4040\" >攻击力提升</FONT>\n<FONT COLOR=\"#ffffff\">可获得与己方编队内人数相同的</FONT><FONT COLOR=\"#40ff40\" >羁绊水晶</FONT><FONT COLOR=\"#ffffff\">！</FONT>");
  assert.ok(ns.api.sameTags(countryStage, p5Text.RESTRICTIONS_COUNTRY_STAGE_TEXT.replace("{0}", "ff6699")));

  // Newly covered & completed live dynamic templates.
  const friendFinish = p5Text.MISSION_FINISH_MESSAGE_FRIEND("未収録ミッション");
  assert.ok(friendFinish.includes("『未収録ミッション』已完成<br>恭喜<br>"), friendFinish);
  assert.ok(friendFinish.includes("COLOR=\"#ff0000\" >战友人数上限已增加1个<br /></FONT>其他奖励请前往礼物箱领取"), friendFinish);
  const friendFinishEmpty = p5Text.MISSION_FINISH_MESSAGE_FRIEND("");
  assert.ok(friendFinishEmpty.includes("『』已完成<br>恭喜"), friendFinishEmpty);

  const encounterConfirm = p5Text.EVENT_PAGE_CONFIRM_OPEN_ENCOUNTER_STAGE_MESSAGE("華霊石", 2, 100, "レイドボス");
  assert.equal(encounterConfirm, "消耗华灵石 2\n要召唤突袭首领吗？\n华灵石　持有量 100 → 98");
  const highRankConfirm = p5Text.EVENT_PAGE_CONFIRM_SUMMON_HIGH_RANK_RAID_MESSAGE("華霊石", 2, 100, "レイドボス");
  assert.ok(highRankConfirm.includes("这个突袭首领非常强大！"), highRankConfirm);
  assert.ok(highRankConfirm.includes("消耗华灵石 2\n要召唤突袭首领吗？\n华灵石　持有量 100 → 98"), highRankConfirm);

  const raidPoint = p5Text.NUMBER_CHANGE_RAID_POINT_SELECT_DIALOG(6, 4);
  assert.ok(raidPoint.includes("消耗突袭点数「<FONT"), raidPoint);
  assert.ok(raidPoint.includes("突袭点数 6 → <FONT"), raidPoint);
  assert.ok(raidPoint.includes("※1次最多消耗6点<br>"), raidPoint);
  assert.ok(raidPoint.includes("※可获得与消耗点数相应倍率的奖励<br>※消耗点数不影响攻击倍率"), raidPoint);

  // Combined MOVIE_WARNING entry.
  const movieWarning = "ムービーを再生しますか？\n通信環境によっては読み込みに時間がかかる場合があります。\n※データ量があるため、Wi-Fi接続時に再生されることを推奨します";
  assert.equal(ns.api.transform(movieWarning), "要播放影片吗？\n加载时间因网络环境而异。\n※数据量较大，建议连接 Wi-Fi 后播放。");

  // Stage 11: World Flower Power formula strictness, trailing newline preservation, and head/tail entity protection.
  assert.equal(
    ns.api.transform("[自身]攻撃属性追加：知徳の力  攻:+0%  防:+0%\n[ブロッサムヒル]の花騎士が装備したときのみ[知徳の力]が発動する"),
    "[自身]追加攻击属性：知德之力  攻:+0%  防:+0%\n仅由[茂盛之丘]的花骑士装备时发动[知德之力]"
  );
  assert.equal(
    ns.api.transform("   [自身]攻撃属性追加：雪原の力  HP:+2%  攻撃力:+2%  防御力:+3%\n[ウィンターローズ]の花騎士が装備したときのみ[雪原の力]が発動する\n"),
    "\u2002\u2002\u2002[自身]追加攻击属性：雪原之力  HP:+2%  攻击力:+2%  防御力:+3%\n仅由[冬之蔷薇]的花骑士装备时发动[雪原之力]\n"
  );
  assert.equal(
    ns.api.transform("[自身]攻撃属性追加：風谷の力\nベルガモットバレー所属の花騎士が装備した時、\nHP+20%  攻撃力+5%  防御力+10%\n"),
    "[自身]追加攻击属性：风谷之力\n由香柠檬谷的花骑士装备时，\nHP+20%  攻击力+5%  防御力+10%\n"
  );
  assert.equal(ns.api.transform("\u3000 [自身]攻撃属性追加：深い森の力"), "\u3000 [自身]追加攻击属性：深林之力");
  const uncuratedEquipDesc = "戦闘中、自身の属性と同じパーティメンバーの攻撃力と防御力が2%上昇\n※未収録花騎士のみ装備可";
  ns.api.otherEntityText.add(uncuratedEquipDesc);
  const wfpBlock = "   [自身]攻撃属性追加：常夏の力  HP:+20%  攻撃力:+5%  防御力:+10%\n[バナナオーシャン]の花騎士が装備したときのみ[常夏の力]が発動する\n";
  assert.equal(ns.api.transform(wfpBlock + uncuratedEquipDesc), wfpBlock + uncuratedEquipDesc);
  assert.equal(ns.api.transform(uncuratedEquipDesc + "\n" + wfpBlock), uncuratedEquipDesc + "\n" + wfpBlock);
  ns.api.otherEntityText.delete(uncuratedEquipDesc);
  const ordinaryEnchantDesc = "[自身]ターン経過に応じ、攻撃力上昇:10%(10ターンで最大)";
  ns.api.otherEntityText.add(ordinaryEnchantDesc);
  const ordinaryWfpInput = "   [自身]攻撃属性追加：深い森の力  攻撃力:+1%  防御力:+1%\n[リリィウッド]の花騎士が装備したときのみ[深い森の力]が発動する\n" + ordinaryEnchantDesc;
  const ordinaryWfpOut = ns.api.transform(ordinaryWfpInput);
  assert.ok(ordinaryWfpOut.startsWith("\u2002\u2002\u2002[自身]追加攻击属性：深林之力  攻击力:+1%  防御力:+1%\n仅由[百合树]的花骑士装备时发动[深林之力]\n"), ordinaryWfpOut);
  assert.ok(!ordinaryWfpOut.includes("ターン経過に応じ"), ordinaryWfpOut);
  ns.api.otherEntityText.delete(ordinaryEnchantDesc);
  for (const invalidPower of [
    "   [自身]攻撃属性追加：雪原の力  魔力:+5%  防御力:+10%\n[ウィンターローズ]の花騎士が装備したときのみ[雪原の力]が発動する\n",
    "   [自身]攻撃属性追加：雪原の力  防:+5%  攻:+10%\n[ウィンターローズ]の花騎士が装備したときのみ[雪原の力]が発動する\n",
    "   [自身]攻撃属性追加：雪原の力  HP:+5%  HP:+10%\n[ウィンターローズ]の花騎士が装備したときのみ[雪原の力]が発動する\n",
    "   [自身]攻撃属性追加：雪原の力  攻:+5%  防:+10%\n[リリィウッド]の花騎士が装備したときのみ[雪原の力]が発動する\n",
    "   [自身]攻撃属性追加：未知の力  攻:+1%  防:+1%\n[ウィンターローズ]の花騎士が装備したときのみ[未知の力]が発動する\n",
    "イベント案内：[自身]攻撃属性追加：雪原の力  攻:+1%  防:+1%\n※詳細はヘルプをご確認ください",
    "   [自身]攻撃属性追加：雪原の力  攻:+1%  防:+1%\n通常説明文テスト",
    "[自身]攻撃属性追加：風谷の力\nリリィウッド所属の花騎士が装備した時、\nHP+20%  攻撃力+5%  防御力+10%\n",
  ]) {
    assert.equal(ns.api.transform(invalidPower), invalidPower);
  }

  // Stage 12A: Unified exclusive equipment effects, ※ restrictions, ownership protection, and truncation restoration.
  assert.equal(
    ns.api.translateEquipmentDescription("戦闘中、自身の属性と同じパーティメンバーの攻撃力と防御力が2%上昇※オナモミのみ装備可※異なる衣装のオナモミには装備できません※装備合成の素材として選択不可"),
    "战斗中，与自身同属性的队伍成员攻击力和防御力提升2%\n※仅苍耳可装备\n※其他版本的苍耳无法装备\n※不可作为装备合成材料"
  );
  assert.equal(
    ns.api.translateEquipmentDescription("戦闘中、自身の属性と同じパーティーメンバーの攻撃力と防御力が2%上昇\n※アブラナ(式典の礼装)のみ装備可\n※異なる衣装のアブラナには装備できません\n※装備合成の素材として選択不可"),
    "战斗中，与自身同属性的队伍成员攻击力和防御力提升2%\n※仅油菜(典礼礼服)可装备\n※其他版本的油菜无法装备\n※不可作为装备合成材料"
  );
  assert.equal(
    ns.api.translateEquipmentDescription("※全ての衣装のアプリコットのみ装備可※装備合成の素材として選択不可"),
    "※杏的各服装版本均可装备\n※不可作为装备合成材料"
  );
  assert.equal(
    ns.api.translateEquipmentDescription("※アルカのみ装備可　※異なる衣装のアルカには装備できません　※装備合成の素材として選択不可"),
    "※仅阿尔卡可装备\n※其他版本的阿尔卡无法装备\n※不可作为装备合成材料"
  );
  assert.equal(
    ns.api.translateEquipmentDescription("戦闘中、自身の攻撃力に、防御力の7%を追加する ※防御力アップアビリティの効果も影響する※全ての衣装のカトレアにのみ装備可※装備合成の素材として選択不可"),
    "战斗中，将自身防御力的7%加到攻击力上\n※计入防御力提升能力的效果\n※卡特兰的各服装版本均可装备\n※不可作为装备合成材料"
  );
  assert.equal(
    ns.api.translateEquipmentDescription("※ネリネ、ウメのみ装備可※装備合成の素材として選択不可"),
    "※仅娜丽花、梅花可装备\n※不可作为装备合成材料"
  );
  // Untranslated exclusive equipment must NEVER half-translate (even without otherEntityText).
  for (const untranslated of [
    "戦闘中、自身の属性と同じパーティメンバーの攻撃力と防御力が2%上昇\n※未収録花騎士のみ装備可\n※装備合成の素材として選択不可",
    "※ネリネ、未収録花騎士のみ装備可※装備合成の素材として選択不可",
    "※全ての衣装の未収録花騎士にのみ装備可※装備合成の素材として選択不可",
    "戦闘中、自身の攻撃力と防御力が5%上昇※ウメのみ装備可※未知の注記テスト",
  ]) {
    assert.equal(ns.api.translateEquipmentDescription(untranslated), undefined);
    assert.equal(ns.api.transform(untranslated), untranslated);
  }
  // Ordinary event ring 欲と渇望の指輪 (392166 / 1392166) name & descriptions.
  assert.equal(ns.api.transform("欲と渇望の指輪"), "欲望与渴求戒指");
  assert.equal(
    ns.api.transform("[自身]吸収付与:20%(1回のスキル発動で最大HPの半分まで回復可能)"),
    "［自身］赋予 20% 吸收（1 次技能发动最多恢复最大 HP 的一半）"
  );
  assert.equal(
    ns.api.transform("[5人]吸収付与:25%(1回のスキル発動で最大HPの半分まで回復可能)"),
    "［5 人］赋予 25% 吸收（1 次技能发动最多恢复最大 HP 的一半）"
  );
  // Evolution preview truncation restoration for wrapped descriptions & WFP-appended setAfterEquipment.
  {
    class EvolutionAfterPreview {
      setBase() {}
      setAfterEquipment() {
        const after = context.root.masterdata.MasterData.Instance.MasterItemList.GetEquipItemData(this._baseEquip.thisMasterItemData.EvolveEquipmentId);
        const text = after.MasterEquipDescription;
        // Simulate calcWordWrap inserting a line break inside the truncated description plus WFP suffix.
        const cut = text.slice(0, text.indexOf("※"));
        this.afterField.text = cut.slice(0, 12) + "\n" + cut.slice(12) + (after.WorldFlowerPowerType > 0 ? "\n" + wfpBlock : "");
      }
    }
    ns.api.installEquipmentStatusPanel({
      consts: { components: { equip_evolution_item: { EquipText: "text", EquipName: "name" } } },
      scenes: { SceneEquipmentEvolutionDialog: EvolutionAfterPreview },
      masterdata: context.root.masterdata,
    });
    const fullRing = "[5人]吸収付与:25%(1回のスキル発動で最大HPの半分まで回復可能)";
    const origItems = context.root.masterdata.MasterData.Instance.MasterItemList;
    try {
      const mockItems = {
        ...origItems,
        GetEquipItemData: (id) => id === 510442 ? {
          MasterEquipDescription: fullRing,
          MasterEquipExclusiveValue: [NaN],
          WorldFlowerPowerType: 2,
        } : {
          MasterEquipDescription: fullRing,
          MasterEquipExclusiveValue: [999999],
          WorldFlowerPowerType: 2,
        },
      };
      context.root.masterdata.MasterData.Instance.MasterItemList = mockItems;
      const p = new EvolutionAfterPreview();
      p.afterField = new PixiText("");
      p._afterFlame = { getText: key => key === "text" ? p.afterField : undefined };
      p._baseEquip = { thisMasterItemData: { EvolveEquipmentId: 510442 } };
      p.setAfterEquipment();
      assert.equal(p.afterField.text, fullRing + "\n" + wfpBlock);
      // Untranslated exclusive equipment must NOT be restored.
      p._baseEquip = { thisMasterItemData: { EvolveEquipmentId: 999999 } };
      p.setAfterEquipment();
      assert.ok(!p.afterField.text.startsWith(fullRing), p.afterField.text);
    } finally {
      context.root.masterdata.MasterData.Instance.MasterItemList = origItems;
    }
  }
  // MasterData ownership protection: untranslated exclusive item whose name contains a curated substring ("ベル") stays protected.
  {
    const origItems = context.root.masterdata.MasterData.Instance.MasterItemList;
    const bellTrapDesc = "戦闘中、自身の属性と同じパーティメンバーの攻撃力と防御力が2%上昇※サンダーソニアのみ装備可※異なる衣装のサンダーソニアには装備できません※装備合成の素材として選択不可";
    const bellTrapSplit = bellTrapDesc.replace(/※/gu, "\n※");
    try {
      context.root.masterdata.MasterData.Instance.MasterItemList = {
        ...origItems,
        DataList: [
          ...(origItems.DataList ?? []),
          { iMasterItemID: 380074, strName: "福音のベル", Description: "", MasterEquipDescription: bellTrapDesc, MasterEquipExclusiveValue: [999181] },
        ],
      };
      ns.api.refreshMasterData(context.root);
      assert.equal(ns.api.transform(bellTrapDesc), bellTrapDesc);
      assert.equal(ns.api.transform(bellTrapSplit), bellTrapSplit);
    } finally {
      context.root.masterdata.MasterData.Instance.MasterItemList = origItems;
      ns.api.refreshMasterData(context.root);
    }
  }

  // Stage 12B: Unified battle skill templates (description(false/true), integer & decimal multipliers, compound, custom strExplanation, continuous green highlight, untranslated protection).
  for (const [jp, expected] of [
    ["敵単体に3倍のダメージを与える", "对敌方单体造成3倍伤害"],
    ["敵単体に2.4倍のダメージを与える", "对敌方单体造成2.4倍伤害"],
    ["敵単体に2.5倍のダメージを与え、HPを吸収する", "对敌方单体造成2.5倍伤害，并吸收HP"],
    ["敵単体に3.2倍のダメージを与え、HPを大吸収する", "对敌方单体造成3.2倍伤害，并吸收大量HP"],
    ["敵全体に2.8倍のダメージを与える", "对敌方全体造成2.8倍伤害"],
    ["敵に3回1.8倍のダメージを与える", "对敌方发动3次攻击，每次造成1.8倍伤害"],
    ["敵2体に3.8倍のダメージを与える", "对2名敌人造成3.8倍伤害"],
    ["現在好感度に応じ敵単体に3.6～4.3倍のダメージを与える", "根据当前好感度，对敌方单体造成3.6～4.3倍伤害"],
    ["敵に2回1.4倍のダメージを与えた後、敵全体に2.2倍のダメージを与える", "对敌方发动2次攻击，每次造成1.4倍伤害，随后对敌方全体造成2.2倍伤害"],
    ["敵全体に、敵が残り1体の場合4.7倍、2体の場合2.8倍、3体の場合2.2倍のダメージを与える", "对敌方全体造成伤害，剩余1名敌人时为4.7倍、2名时为2.8倍、3名时为2.2倍"],
    ["敵単体に4.3倍のダメージを与える。※このスキルは敵の防御力を無視する", "对敌方单体造成4.3倍伤害。 ※此技能无视敌方防御力"],
    ["敵全体に2.8倍のダメージを与える ※このスキルは敵の回避を無効化する", "对敌方全体造成2.8倍伤害 ※此技能使敌方回避无效化"],
    ["敵単体に4.2倍のダメージを与え、味方の体力を少量回復する（PTの総HPの25%分まで回復可能）", "对敌方单体造成4.2倍伤害，并为己方少量回复HP（最多回复队伍总HP的25%）"],
    ["敵全体に2.8倍のダメージを与える　※変身中は『アステル・オブ・アイテル』となり、敵全体に3.4倍のダメージを与える", "对敌方全体造成2.8倍伤害\n※变身期间变为『以太之星』，对敌方全体造成3.4倍伤害"],
  ]) {
    assert.equal(ns.api.translateBattleSkillDescription(jp), expected);
  }
  // Continuous green highlighting in makeHTMLTextColor for standard & compound battle skills.
  {
    const prevActive = ns.state.activeSkill;
    ns.state.activeSkill = { bounds: [590, 20, true], whale: false };
    try {
      const singleHtml = context.root.util.StringUtil.makeHTMLTextColor("敵単体に2.4倍のダメージを与える", /[0-9]+/gu, 16);
      assert.ok(singleHtml.includes(">敌方单体<") && singleHtml.includes(">2.4倍<"), singleHtml);
      const multiHtml = context.root.util.StringUtil.makeHTMLTextColor("敵に3回1.8倍のダメージを与える", /[0-9]+/gu, 16);
      assert.ok(multiHtml.includes(">3次<") && multiHtml.includes(">1.8倍<") && !multiHtml.includes("每<"), multiHtml);
      const remainHtml = context.root.util.StringUtil.makeHTMLTextColor("敵2体に、敵が残り1体の場合4.7倍、2体の場合2.8倍、3体の場合2.2倍のダメージを与える", /[0-9]+/gu, 16);
      assert.ok(remainHtml.includes(">2名<") && remainHtml.includes(">1名<") && remainHtml.includes(">4.7倍<"), remainHtml);
    } finally {
      ns.state.activeSkill = prevActive;
    }
  }
  // Untranslated character battle skills must stay Japanese in BOTH translateBattleSkillDescription and transform.
  {
    const uncuratedSkill = "敵に3回1.13倍のダメージを与える";
    ns.api.battleSkillDescriptions.add(uncuratedSkill);
    try {
      assert.equal(ns.api.translateBattleSkillDescription(uncuratedSkill), undefined);
      assert.equal(ns.api.transform(uncuratedSkill), uncuratedSkill);
    } finally {
      ns.api.battleSkillDescriptions.delete(uncuratedSkill);
    }
  }
  // Raw {1} template placeholder is NOT matched by battleSkills.patterns; scopedEntries.battleSkill stays scoped.
  assert.equal(ns.api.translatePattern("敵単体に{1}倍のダメージを与える", ns.state.catalog.ui.compiledBattleSkillPatterns), undefined);
  assert.equal(ns.api.translateBattleSkillDescription("無効化"), "无效化");

  // Stage 13B defense-in-depth: WFP + untranslated restriction stays untouched even without otherEntityText.
  assert.equal(ns.api.transform(wfpBlock + uncuratedEquipDesc), wfpBlock + uncuratedEquipDesc);
  assert.equal(ns.api.transform(uncuratedEquipDesc + "\n" + wfpBlock), uncuratedEquipDesc + "\n" + wfpBlock);
}

// Stage 15: cache-eviction / stale-message redraw parity + world-search vs pack description consistency.
{
  const s15Text = {
    STORAGE_CHARA_MATERIAL_DIALOG_SELL_NUMBERCHANGE_HTML5: '<FONT SIZE="20"></FONT>' + layoutPrefix + plainFont
      + "{0}を" + red + " {1} </font>個 売却しますか？<br><br><br><br><br> {2} 所持数 　{3} -> " + red + "{4}</font></P></TEXTFORMAT>",
    GIFT_REFINE_EXCHANGE_DIALOG_MESSAGE_HTML5: '<FONT SIZE="20">　<br /></FONT>' + layoutPrefix + plainFont
      + "{0}を {1} 使用して<br>{2}を {3} 精製しますか？<br><br><br><br><br><br>{4}所持数 {5} -> {6}</P></TEXTFORMAT>",
    EQUIPMENT_REFINE_EXCHANGE_WARNING_MATERIAL: red + "※+8以上の装備が含まれています</font>",
    EQUIPMENT_REFINE_EXCHANGE_DIALOG_MESSAGE: layoutPrefix + plainFont.replace('SIZE="20"', 'SIZE="16"')
      + "{0}を {1} 使用して、{2}を {3} 精製しますか？<br>{4}に精製した装備はうしなわれます<br>{5}"
      + '<br><font size="14">※1度に大量の精製を行うと、完了まで時間がかかる場合があります    </font>'
      + "<br><br><br><br><br>{6}所持数 {7} -> {8}</P></TEXTFORMAT>",
    EXCHANGE_MESSAGE_CONFIRM2: '<FONT SIZE="20">　<br /></FONT>' + layoutPrefix + plainFont
      + "{0}を{1}消費して<br>{2}を {3} 交換しますか？<br><br><br><br>{4}所持数 {5} -> {6}</P></TEXTFORMAT>",
    EXCHANGE_MESSAGE_EXCHANGE_COMPLETE2: '<FONT SIZE="20">　<br /></FONT><TEXTFORMAT LEFTMARGIN="5" RIGHTMARGIN="5" LEADING="4" EMBEDFONTS="0">'
      + '<FONT SIZE="20" LETTERSPACING="0" KERNING="0" EMBEDFONTS="0">{0}を{1}交換しました<br>プレゼントボックスよりお受け取りください</P></TEXTFORMAT>',
  };
  const s15Util = { substitute: (s, ...a) => s.replace(/\{(\d+)\}/gu, (_, i) => a[i]) };
  ns.api.installRichItemMessages(s15Util, s15Text);
  const cases = [
    s15Util.substitute(s15Text.EXCHANGE_MESSAGE_CONFIRM2, "華霊石", red + "200</font>", "ヒャクニチソウ(不在の友を思う水着)", red + "2</font>", "華霊石", "300", red + "100</font>"),
    s15Util.substitute(s15Text.EXCHANGE_MESSAGE_CONFIRM2, "華霊石", red + "200</font>", "オモイデ種×100個", red + "2</font>", "華霊石", "300", red + "100</font>"),
    s15Util.substitute(s15Text.EXCHANGE_MESSAGE_CONFIRM2, "華霊石", red + "200</font>", "未収録の友を思うテスト装備", red + "2</font>", "華霊石", "300", red + "100</font>"),
    s15Util.substitute(s15Text.EXCHANGE_MESSAGE_EXCHANGE_COMPLETE2, "ヒャクニチソウ(不在の友を思う水着)", red + "2</font>"),
    s15Util.substitute(s15Text.STORAGE_CHARA_MATERIAL_DIALOG_SELL_NUMBERCHANGE_HTML5, "首飾りオキタエール(銀)", "1", "首飾りオキタエール(銀)", "346", "345"),
    s15Util.substitute(s15Text.GIFT_REFINE_EXCHANGE_DIALOG_MESSAGE_HTML5, "首飾りオキタエール(銀)", red + "5</font>", "ヒャクニチソウ(不在の友を思う水着)", red + "1</font>", "首飾りオキタエール(銀)", "17", red + "12</font>"),
    s15Util.substitute(s15Text.EQUIPMENT_REFINE_EXCHANGE_DIALOG_MESSAGE, "盾の首飾り", red + "4</font>", "華霊石", red + "1</font>", "華霊石", s15Text.EQUIPMENT_REFINE_EXCHANGE_WARNING_MATERIAL, "盾の首飾り", "12", red + "8</font>"),
  ];
  const initial = cases.map(msg => ns.api.translateRichSource(msg));
  // Flood the 32-entry cache with 40 distinct messages to guarantee complete eviction.
  for (let i = 0; i < 40; i++) {
    s15Util.substitute(s15Text.EXCHANGE_MESSAGE_CONFIRM2, "華霊石", red + (i + 1) + "</font>", "華霊石", red + (i + 1) + "</font>", "華霊石", "999", red + (998 - i) + "</font>");
  }
  cases.forEach((msg, idx) => {
    const redrawn = ns.api.translateRichSource(msg);
    assert.equal(redrawn, initial[idx], `stale redraw mismatch at case ${idx}`);
  });
  assert.ok(initial[0].includes("兑换百日菊(思念远友的泳装) " + red + "2</font> 吗？"));
  assert.ok(initial[1].includes("兑换回忆种子×100 个 " + red + "2</font> 吗？"));
  assert.ok(initial[2].includes("兑换未収録の友を思うテスト装備 " + red + "2</font> 吗？"));
  assert.ok(initial[3].includes("已兑换百日菊(思念远友的泳装) " + red + "2</font>"));

  // World search result vs pack description consistency (604616/604761) while preserving untranslated items.
  for (const [src, exp] of [
    ["しゃけ\n庭園の模様替えをすることができます", "鲑鱼\n可重新布置庭园"],
    ["豚さん\n庭園の模様替えをすることができます", "小猪\n可重新布置庭园"],
  ]) {
    worldResult.setContent(src);
    packScene.itemPopup.setContent(src);
    assert.equal(worldResult.content.updateText(false), exp);
    assert.equal(packScene.itemPopup.content.updateText(false), exp);
  }
  worldResult.setContent("未収録の庭具テスト\n庭園の模様替えをすることができます");
  assert.equal(worldResult.content.updateText(false), "未収録の庭具テスト\n庭園の模様替えをすることができます");

  // Aquarium cruiser skill names in whale_cruiser_organize_list_item resolve via whaleEntries;
  // pure English DARTS・SHOOT stays verbatim and non-whale scope remains protected.
  const whaleSkillField = { nativeName: true, whale: true };
  assert.equal(ns.api.translateBattleSkillField("マンタ=レイ", whaleSkillField), "蝠鲼射线");
  assert.equal(ns.api.translateBattleSkillField("カジキャノン", whaleSkillField), "旗鱼炮");
  assert.equal(ns.api.translateBattleSkillField("ロブ・スターキャノン", whaleSkillField), "龙虾星炮");
  assert.equal(ns.api.translateBattleSkillField("アンコウラッシュ", whaleSkillField), "鮟鱇突袭");
  assert.equal(ns.api.translateBattleSkillField("DARTS・SHOOT", whaleSkillField), undefined);
  assert.equal(ns.api.translateWhaleText("DARTS・SHOOT"), "DARTS・SHOOT");
  assert.equal(ns.api.translateBattleSkillField("マンタ=レイ", { nativeName: true }), undefined);
}

console.log("OK: 剧情 BIN 基线哈希、剧情规则边界和回退、Hook 叠加、实体索引、模板渲染和原文保护");

await import("./verify-voice-subtitles.mjs");
