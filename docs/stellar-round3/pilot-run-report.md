# Ten-merchant pilot run

Stellar **testnet**, 2027-01-01T13:08:25.366Z to 2027-01-01T13:12:51.517Z.

- Confirmed transactions: **111**: 29 instant settlements, 2 end-of-day batches and 80 payouts
- Test payments: **60**, of which 30 were settled in the 2 batches
- Merchant wallets: **10**
- Failed checks: **0**

The ten businesses are invented test accounts. Payments were created by the script and passed through the normal backend code; M-PESA payouts are simulated. The USDC is a test asset issued for this run. The end-of-day sweep was started by hand instead of waiting for 23:59; a batch is one transaction with one payment per merchant.

Checks: every KES balance, every USDC wallet balance against the ledger, the treasury wallet, and the sender, receiver and amount of every transaction as read back from Horizon.

Treasury wallet: `GB64EBXYU4YGEA2KH4OLABOMMOQ7XPEE7E62IR24OJTFN5IOVOOMPPXY`  
Test USDC issuer: `GAJF7DDXSNRGS2B2FHK53BRA7ZB72CIFRWDIVQU7HCFK6LUTEQJMW7QP`

| Merchant | Wallet | Settlements | Payouts | USDC left |
|---|---|---|---|---|
| Wanjiku Fresh Greens Ltd | [GDHH7D…ZQ7BYG](https://stellar.expert/explorer/testnet/account/GDHH7DYNBZB5UKMKQMMUERWHBBZQDBXZQCK5E2KDAXVYW5EZC6ZQ7BYG) | 6 | 8 | 4.3233846 |
| Kilimani Brew House | [GBZ7EY…FCOPR7](https://stellar.expert/explorer/testnet/account/GBZ7EYKWTUTW53IRQQ4RSI6C65X36F74IKQOAPHFKUGQNH3NQPFCOPR7) | 6 | 8 | 12.1161232 |
| Pwani Fresh Fish Traders | [GBPLQD…XSICNH](https://stellar.expert/explorer/testnet/account/GBPLQDLHB4ASYTD4NOKAHHSPX6K3ZQI75EJC7AIXANJZU5JQETXSICNH) | 6 | 8 | 16.6161229 |
| Rift Valley Dairy Cooperative | [GCJ5H2…WW4MXF](https://stellar.expert/explorer/testnet/account/GCJ5H2UWP4MPSOZBEUPIPLHBZFP54OBGJ6ZYG3XEGIWVS3ZEK2WW4MXF) | 6 | 8 | 5.3387077 |
| Lakeside Hardware & Building Supplies | [GBBCB7…YOUD56](https://stellar.expert/explorer/testnet/account/GBBCB7T4HRCQM2GGZOK7F35D5J3CHBEGO3PGIV2N23275N4YQXYOUD56) | 5 | 8 | 4.8274154 |
| Thika Road Bakers | [GBVMOI…H6BGUS](https://stellar.expert/explorer/testnet/account/GBVMOI2AKSIOILVJBG66COG6F6Q5AZUXSCRN2TSACJPWAYOZGWH6BGUS) | 6 | 8 | 6.484677 |
| Eldoret Agrovet Supplies | [GAD3AB…WKHX5T](https://stellar.expert/explorer/testnet/account/GAD3ABGU7JI3CGJWBTM6WQS3LISTBRT7KBUWDURLFHIR64YZUVWKHX5T) | 6 | 8 | 9.6927384 |
| Machakos Uniform Tailors | [GB4MQQ…BN52UB](https://stellar.expert/explorer/testnet/account/GB4MQQGAZ3EQWXWOYQCVBNIRP2IFVLPZR3IQQP6UZV25SU7DXPBN52UB) | 6 | 8 | 12.4620924 |
| Nyeri Hills Coffee Traders | [GBW4BX…56NO55](https://stellar.expert/explorer/testnet/account/GBW4BXAHSBETDV4YVKXX6D4QLEIF5P43GQW5PDBU2ZJZ4EWIFO56NO55) | 6 | 8 | 18.6846768 |
| Kisii Phone & Repair Centre | [GCZMY3…ASYT6U](https://stellar.expert/explorer/testnet/account/GCZMY3J4TCA2QNJLC773PTPIUXBMFPBJTHTEOXEM6LPYUVITO3ASYT6U) | 6 | 8 | 2.2540308 |

## End-of-day batches

| Batch | Payments | Merchants (operations) | KES | USDC | Transaction |
|---|---|---|---|---|---|
| B20270101-1 | 20 | 10 | 19017.5 | 146.2884615 | [010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506](https://stellar.expert/explorer/testnet/tx/010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506) |
| B20270101-2 | 10 | 10 | 10015 | 77.0384614 | [76fd4a61c384b22306616163d404b2b1af64e9e47e8142ff7d8b4fa8e2e4c870](https://stellar.expert/explorer/testnet/tx/76fd4a61c384b22306616163d404b2b1af64e9e47e8142ff7d8b4fa8e2e4c870) |

Log:

```
2027-01-01T13:11:19.077Z B20270101-1 manual sweep: 20 payments for 10 merchants, KES 19017.5 -> 146.2884615 USDC in one transaction of 10 operations
2027-01-01T13:11:24.553Z B20270101-1 confirmed on Stellar: https://stellar.expert/explorer/testnet/tx/010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506
2027-01-01T13:11:24.722Z B20270101-2 manual sweep: 10 payments for 10 merchants, KES 10015 -> 77.0384614 USDC in one transaction of 10 operations
2027-01-01T13:11:34.237Z B20270101-2 confirmed on Stellar: https://stellar.expert/explorer/testnet/tx/76fd4a61c384b22306616163d404b2b1af64e9e47e8142ff7d8b4fa8e2e4c870
```

## Payments and payouts

| # | Merchant | Type | USDC | Transaction |
|---|---|---|---|---|
| 1 | Rift Valley Dairy Cooperative | Settlement | 7.3846154 | [21875c02c11c3355e9fa90999839e1d03dcfe5347dd2f14c6ed9b68f1d76f7c7](https://stellar.expert/explorer/testnet/tx/21875c02c11c3355e9fa90999839e1d03dcfe5347dd2f14c6ed9b68f1d76f7c7) |
| 2 | Wanjiku Fresh Greens Ltd | Settlement | 2.3076923 | [dbcb7917819edcd00073644fa5f24a08c6179106759ca34414eb8a4be59d78e6](https://stellar.expert/explorer/testnet/tx/dbcb7917819edcd00073644fa5f24a08c6179106759ca34414eb8a4be59d78e6) |
| 3 | Kisii Phone & Repair Centre | Settlement | 1.6153846 | [babcb859c6466af1bfa5f0885106f6fab77b2cc7c12de36bd8a64afe6a08a93a](https://stellar.expert/explorer/testnet/tx/babcb859c6466af1bfa5f0885106f6fab77b2cc7c12de36bd8a64afe6a08a93a) |
| 4 | Machakos Uniform Tailors | Settlement | 4.3846154 | [a2031f8c9a502eae89036bf1c07c0e8a3f0757c8e59ba552c95ebf83fa8b678a](https://stellar.expert/explorer/testnet/tx/a2031f8c9a502eae89036bf1c07c0e8a3f0757c8e59ba552c95ebf83fa8b678a) |
| 5 | Pwani Fresh Fish Traders | Settlement | 5.8461538 | [cf2eb717eb295b60536bbda039db92a4f591ba4c847879b4fba8d92d6e89808e](https://stellar.expert/explorer/testnet/tx/cf2eb717eb295b60536bbda039db92a4f591ba4c847879b4fba8d92d6e89808e) |
| 6 | Thika Road Bakers | Settlement | 3.4615385 | [d14328b862d21baca89508e2ba272fe45ff47855275502a09b24c211e472113d](https://stellar.expert/explorer/testnet/tx/d14328b862d21baca89508e2ba272fe45ff47855275502a09b24c211e472113d) |
| 7 | Kilimani Brew House | Settlement | 12.3076923 | [9f33a0bff9e021a085e5103501689ee46e20397d9e8a94240a3f7dce28bb141f](https://stellar.expert/explorer/testnet/tx/9f33a0bff9e021a085e5103501689ee46e20397d9e8a94240a3f7dce28bb141f) |
| 8 | Eldoret Agrovet Supplies | Settlement | 9.8461538 | [f7f6744f9d1cc2823a2821a883f649f1babffdcab39d991420d7653eec64c1d1](https://stellar.expert/explorer/testnet/tx/f7f6744f9d1cc2823a2821a883f649f1babffdcab39d991420d7653eec64c1d1) |
| 9 | Nyeri Hills Coffee Traders | Settlement | 25.8461538 | [9896d5e6c5fc615e90bf05f3c438494521882256943d2b52ec8522a3b58a2dd4](https://stellar.expert/explorer/testnet/tx/9896d5e6c5fc615e90bf05f3c438494521882256943d2b52ec8522a3b58a2dd4) |
| 10 | Kilimani Brew House | Settlement | 3.6538462 | [1f2a148b1794d8ccc40ea939260cf5944ca3c7b35e3f3252d89266966d0ea4ef](https://stellar.expert/explorer/testnet/tx/1f2a148b1794d8ccc40ea939260cf5944ca3c7b35e3f3252d89266966d0ea4ef) |
| 11 | Wanjiku Fresh Greens Ltd | Settlement | 4.9230769 | [d03c4369d8e6a0fcb6164caec5acf4cdd5fd05ce0007c2502dce5e9856ac9ddc](https://stellar.expert/explorer/testnet/tx/d03c4369d8e6a0fcb6164caec5acf4cdd5fd05ce0007c2502dce5e9856ac9ddc) |
| 12 | Pwani Fresh Fish Traders | Settlement | 29.5384615 | [316c52763c443f73ce1d1bf1ac1f30878bb44430c9df5d808353f12c2677fe42](https://stellar.expert/explorer/testnet/tx/316c52763c443f73ce1d1bf1ac1f30878bb44430c9df5d808353f12c2677fe42) |
| 13 | Nyeri Hills Coffee Traders | Settlement | 11.3076923 | [666c68f210272bca2667eda34caabc40688af721900c44ebc34e4dadf69925e4](https://stellar.expert/explorer/testnet/tx/666c68f210272bca2667eda34caabc40688af721900c44ebc34e4dadf69925e4) |
| 14 | Machakos Uniform Tailors | Settlement | 22.1538462 | [3efb7b4bcd450a4afdd0eda276b129882a4f4698667529b57479450f065bf510](https://stellar.expert/explorer/testnet/tx/3efb7b4bcd450a4afdd0eda276b129882a4f4698667529b57479450f065bf510) |
| 15 | Rift Valley Dairy Cooperative | Settlement | 3.2307692 | [5cea6e5ac6f34dc832d20338c24d85c8689d5086cce9dcd641eac47d56a5319d](https://stellar.expert/explorer/testnet/tx/5cea6e5ac6f34dc832d20338c24d85c8689d5086cce9dcd641eac47d56a5319d) |
| 16 | Eldoret Agrovet Supplies | Settlement | 2.9230769 | [ea87ebdeb8dbec9a9ca61157c9750ee471c6aea8e8c08e42ed4d1459ea7c432e](https://stellar.expert/explorer/testnet/tx/ea87ebdeb8dbec9a9ca61157c9750ee471c6aea8e8c08e42ed4d1459ea7c432e) |
| 17 | Lakeside Hardware & Building Supplies | Settlement | 2.8846154 | [ad4156474b38b108f96d98becf4d69dd818ce6915ed627b8b0fb4830a4e1d03a](https://stellar.expert/explorer/testnet/tx/ad4156474b38b108f96d98becf4d69dd818ce6915ed627b8b0fb4830a4e1d03a) |
| 18 | Kisii Phone & Repair Centre | Settlement | 1.1538462 | [10cab3448da72ea7ac3d986d9103d3c969f915b915eb2a6285e2c578a08f3c1d](https://stellar.expert/explorer/testnet/tx/10cab3448da72ea7ac3d986d9103d3c969f915b915eb2a6285e2c578a08f3c1d) |
| 19 | Thika Road Bakers | Settlement | 7.3846154 | [e58e8f36f621e3199e75bb5f1a2d637ef9cdc298b10007bf8157bb4e01ead555](https://stellar.expert/explorer/testnet/tx/e58e8f36f621e3199e75bb5f1a2d637ef9cdc298b10007bf8157bb4e01ead555) |
| 20 | Kilimani Brew House | Settlement | 18.4615385 | [384f132e31811b3dd9cd599b5bbcf933464322e98bb68bc570a80b468e2a9e2f](https://stellar.expert/explorer/testnet/tx/384f132e31811b3dd9cd599b5bbcf933464322e98bb68bc570a80b468e2a9e2f) |
| 21 | Wanjiku Fresh Greens Ltd | Settlement | 1.4615385 | [b3a88c5245ea0a99f8ee6787adc017c78a8f59fbe68c4ec1b589edda2be51c3b](https://stellar.expert/explorer/testnet/tx/b3a88c5245ea0a99f8ee6787adc017c78a8f59fbe68c4ec1b589edda2be51c3b) |
| 22 | Rift Valley Dairy Cooperative | Settlement | 2.3076923 | [c8c5413af74ef61ad682af7cf4f6b899ca6e8a90d0ed93690f5ba3bf73e90da8](https://stellar.expert/explorer/testnet/tx/c8c5413af74ef61ad682af7cf4f6b899ca6e8a90d0ed93690f5ba3bf73e90da8) |
| 23 | Eldoret Agrovet Supplies | Settlement | 14.7692308 | [915d3ea1ea13bb5237e158cdbb42117b156d54e109b1f60ffbc196a7252e6ba6](https://stellar.expert/explorer/testnet/tx/915d3ea1ea13bb5237e158cdbb42117b156d54e109b1f60ffbc196a7252e6ba6) |
| 24 | Nyeri Hills Coffee Traders | Settlement | 8.0769231 | [5afcd4dc6ace15651c9bc88e0244f0167557b2d639be669848ba564a34ca2727](https://stellar.expert/explorer/testnet/tx/5afcd4dc6ace15651c9bc88e0244f0167557b2d639be669848ba564a34ca2727) |
| 25 | Pwani Fresh Fish Traders | Settlement | 12.9230769 | [adf74564e5f7555800dadf0146d50026f32607015a453a80bd2417582638493f](https://stellar.expert/explorer/testnet/tx/adf74564e5f7555800dadf0146d50026f32607015a453a80bd2417582638493f) |
| 26 | Thika Road Bakers | Settlement | 2.1923077 | [892560638bdfe04a34561956b51f563a6fac2ae9a3976930b05bdfd96d2f52cc](https://stellar.expert/explorer/testnet/tx/892560638bdfe04a34561956b51f563a6fac2ae9a3976930b05bdfd96d2f52cc) |
| 27 | Lakeside Hardware & Building Supplies | Settlement | 6.1538462 | [35cae3b69d341ad2f9ae039d35d71bbb097c126dc8dfaf3da069389aba0318ae](https://stellar.expert/explorer/testnet/tx/35cae3b69d341ad2f9ae039d35d71bbb097c126dc8dfaf3da069389aba0318ae) |
| 28 | Kisii Phone & Repair Centre | Settlement | 2.4615385 | [d8d206137fa83b36bdb59e7bc844f524829f104c9e8769292714dd9bf13f6546](https://stellar.expert/explorer/testnet/tx/d8d206137fa83b36bdb59e7bc844f524829f104c9e8769292714dd9bf13f6546) |
| 29 | Machakos Uniform Tailors | Settlement | 9.6923077 | [f5ef208b9bccae0ef9283d3534e3769cb0fe5e04df3ab3b9e9e24f8b6b5d87b9](https://stellar.expert/explorer/testnet/tx/f5ef208b9bccae0ef9283d3534e3769cb0fe5e04df3ab3b9e9e24f8b6b5d87b9) |
| 30 | Machakos Uniform Tailors | Settlement, batch B20270101-1 | 6.9230769 | [010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506](https://stellar.expert/explorer/testnet/tx/010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506) |
| 31 | Eldoret Agrovet Supplies | Settlement, batch B20270101-1 | 6.4615385 | [010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506](https://stellar.expert/explorer/testnet/tx/010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506) |
| 32 | Kisii Phone & Repair Centre | Settlement, batch B20270101-1 | 0.7307692 | [010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506](https://stellar.expert/explorer/testnet/tx/010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506) |
| 33 | Rift Valley Dairy Cooperative | Settlement, batch B20270101-1 | 4.9230769 | [010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506](https://stellar.expert/explorer/testnet/tx/010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506) |
| 34 | Pwani Fresh Fish Traders | Settlement, batch B20270101-1 | 9.2307692 | [010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506](https://stellar.expert/explorer/testnet/tx/010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506) |
| 35 | Thika Road Bakers | Settlement, batch B20270101-1 | 11.0769231 | [010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506](https://stellar.expert/explorer/testnet/tx/010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506) |
| 36 | Wanjiku Fresh Greens Ltd | Settlement, batch B20270101-1 | 7.3846154 | [010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506](https://stellar.expert/explorer/testnet/tx/010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506) |
| 37 | Kilimani Brew House | Settlement, batch B20270101-1 | 8.0769231 | [010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506](https://stellar.expert/explorer/testnet/tx/010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506) |
| 38 | Nyeri Hills Coffee Traders | Settlement, batch B20270101-1 | 17.2307692 | [010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506](https://stellar.expert/explorer/testnet/tx/010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506) |
| 39 | Lakeside Hardware & Building Supplies | Settlement, batch B20270101-1 | 1.8269231 | [010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506](https://stellar.expert/explorer/testnet/tx/010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506) |
| 40 | Thika Road Bakers | Settlement, batch B20270101-1 | 4.8461538 | [010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506](https://stellar.expert/explorer/testnet/tx/010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506) |
| 41 | Kilimani Brew House | Settlement, batch B20270101-1 | 5.7692308 | [010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506](https://stellar.expert/explorer/testnet/tx/010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506) |
| 42 | Wanjiku Fresh Greens Ltd | Settlement, batch B20270101-1 | 3.2307692 | [010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506](https://stellar.expert/explorer/testnet/tx/010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506) |
| 43 | Kisii Phone & Repair Centre | Settlement, batch B20270101-1 | 3.6923077 | [010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506](https://stellar.expert/explorer/testnet/tx/010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506) |
| 44 | Rift Valley Dairy Cooperative | Settlement, batch B20270101-1 | 1.4615385 | [010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506](https://stellar.expert/explorer/testnet/tx/010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506) |
| 45 | Pwani Fresh Fish Traders | Settlement, batch B20270101-1 | 19.6923077 | [010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506](https://stellar.expert/explorer/testnet/tx/010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506) |
| 46 | Nyeri Hills Coffee Traders | Settlement, batch B20270101-1 | 5.1153846 | [010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506](https://stellar.expert/explorer/testnet/tx/010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506) |
| 47 | Lakeside Hardware & Building Supplies | Settlement, batch B20270101-1 | 9.2307692 | [010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506](https://stellar.expert/explorer/testnet/tx/010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506) |
| 48 | Eldoret Agrovet Supplies | Settlement, batch B20270101-1 | 4.6153846 | [010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506](https://stellar.expert/explorer/testnet/tx/010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506) |
| 49 | Machakos Uniform Tailors | Settlement, batch B20270101-1 | 14.7692308 | [010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506](https://stellar.expert/explorer/testnet/tx/010eb7402498d765e35de30fb1ed74d117383e106b011afb59006b43b22f2506) |
| 50 | Wanjiku Fresh Greens Ltd | Settlement, batch B20270101-2 | 2.3076923 | [76fd4a61c384b22306616163d404b2b1af64e9e47e8142ff7d8b4fa8e2e4c870](https://stellar.expert/explorer/testnet/tx/76fd4a61c384b22306616163d404b2b1af64e9e47e8142ff7d8b4fa8e2e4c870) |
| 51 | Kilimani Brew House | Settlement, batch B20270101-2 | 12.3076923 | [76fd4a61c384b22306616163d404b2b1af64e9e47e8142ff7d8b4fa8e2e4c870](https://stellar.expert/explorer/testnet/tx/76fd4a61c384b22306616163d404b2b1af64e9e47e8142ff7d8b4fa8e2e4c870) |
| 52 | Pwani Fresh Fish Traders | Settlement, batch B20270101-2 | 5.8461538 | [76fd4a61c384b22306616163d404b2b1af64e9e47e8142ff7d8b4fa8e2e4c870](https://stellar.expert/explorer/testnet/tx/76fd4a61c384b22306616163d404b2b1af64e9e47e8142ff7d8b4fa8e2e4c870) |
| 53 | Machakos Uniform Tailors | Settlement, batch B20270101-2 | 4.3846154 | [76fd4a61c384b22306616163d404b2b1af64e9e47e8142ff7d8b4fa8e2e4c870](https://stellar.expert/explorer/testnet/tx/76fd4a61c384b22306616163d404b2b1af64e9e47e8142ff7d8b4fa8e2e4c870) |
| 54 | Eldoret Agrovet Supplies | Settlement, batch B20270101-2 | 9.8461538 | [76fd4a61c384b22306616163d404b2b1af64e9e47e8142ff7d8b4fa8e2e4c870](https://stellar.expert/explorer/testnet/tx/76fd4a61c384b22306616163d404b2b1af64e9e47e8142ff7d8b4fa8e2e4c870) |
| 55 | Nyeri Hills Coffee Traders | Settlement, batch B20270101-2 | 25.8461538 | [76fd4a61c384b22306616163d404b2b1af64e9e47e8142ff7d8b4fa8e2e4c870](https://stellar.expert/explorer/testnet/tx/76fd4a61c384b22306616163d404b2b1af64e9e47e8142ff7d8b4fa8e2e4c870) |
| 56 | Thika Road Bakers | Settlement, batch B20270101-2 | 3.4615385 | [76fd4a61c384b22306616163d404b2b1af64e9e47e8142ff7d8b4fa8e2e4c870](https://stellar.expert/explorer/testnet/tx/76fd4a61c384b22306616163d404b2b1af64e9e47e8142ff7d8b4fa8e2e4c870) |
| 57 | Kisii Phone & Repair Centre | Settlement, batch B20270101-2 | 1.6153846 | [76fd4a61c384b22306616163d404b2b1af64e9e47e8142ff7d8b4fa8e2e4c870](https://stellar.expert/explorer/testnet/tx/76fd4a61c384b22306616163d404b2b1af64e9e47e8142ff7d8b4fa8e2e4c870) |
| 58 | Lakeside Hardware & Building Supplies | Settlement, batch B20270101-2 | 4.0384615 | [76fd4a61c384b22306616163d404b2b1af64e9e47e8142ff7d8b4fa8e2e4c870](https://stellar.expert/explorer/testnet/tx/76fd4a61c384b22306616163d404b2b1af64e9e47e8142ff7d8b4fa8e2e4c870) |
| 59 | Rift Valley Dairy Cooperative | Settlement, batch B20270101-2 | 7.3846154 | [76fd4a61c384b22306616163d404b2b1af64e9e47e8142ff7d8b4fa8e2e4c870](https://stellar.expert/explorer/testnet/tx/76fd4a61c384b22306616163d404b2b1af64e9e47e8142ff7d8b4fa8e2e4c870) |
| 60 | Kilimani Brew House | Payout | 6.0576 | [95983894ba84e180f4329eb4b786cc357469e63ed0fe1568d0e7bcd52489cb02](https://stellar.expert/explorer/testnet/tx/95983894ba84e180f4329eb4b786cc357469e63ed0fe1568d0e7bcd52489cb02) |
| 61 | Wanjiku Fresh Greens Ltd | Payout | 2.1615 | [16092754cca63831cc0138e9470c19c248af93530a37f25f88fad1caa0f509db](https://stellar.expert/explorer/testnet/tx/16092754cca63831cc0138e9470c19c248af93530a37f25f88fad1caa0f509db) |
| 62 | Thika Road Bakers | Payout | 3.2423 | [a584e5b679591f75f6f7f48b077702a3e0a687d9c11788338cbe28922d588c4f](https://stellar.expert/explorer/testnet/tx/a584e5b679591f75f6f7f48b077702a3e0a687d9c11788338cbe28922d588c4f) |
| 63 | Lakeside Hardware & Building Supplies | Payout | 2.4134 | [027b58d6264dd4de1f5b0b64325bb395458522e862f865ebd8feedcb71550945](https://stellar.expert/explorer/testnet/tx/027b58d6264dd4de1f5b0b64325bb395458522e862f865ebd8feedcb71550945) |
| 64 | Eldoret Agrovet Supplies | Payout | 4.8461 | [52557b8d4c4c4b7cc7237a97a9ad23b69a2a934acfbee93ad366f5b506583339](https://stellar.expert/explorer/testnet/tx/52557b8d4c4c4b7cc7237a97a9ad23b69a2a934acfbee93ad366f5b506583339) |
| 65 | Pwani Fresh Fish Traders | Payout | 8.3076 | [e91d797037502b5ce0c72185b25e9d526b664024e887302695e9ff6f8f6a9eb9](https://stellar.expert/explorer/testnet/tx/e91d797037502b5ce0c72185b25e9d526b664024e887302695e9ff6f8f6a9eb9) |
| 66 | Rift Valley Dairy Cooperative | Payout | 2.6692 | [dfb156f6740e81b76eded3b9146fa7a2fa4aa8422accce90fec389cb6a352a51](https://stellar.expert/explorer/testnet/tx/dfb156f6740e81b76eded3b9146fa7a2fa4aa8422accce90fec389cb6a352a51) |
| 67 | Machakos Uniform Tailors | Payout | 6.2307 | [47f0225c2bd2a3bf0275136ec14f8c672d9a604a94b3ff971899220ef7a8fe2c](https://stellar.expert/explorer/testnet/tx/47f0225c2bd2a3bf0275136ec14f8c672d9a604a94b3ff971899220ef7a8fe2c) |
| 68 | Kisii Phone & Repair Centre | Payout | 1.1269 | [b3a9dcd80cb56fa17ff8c864be2c8bcf9c81f8303152250df6886442a7960af0](https://stellar.expert/explorer/testnet/tx/b3a9dcd80cb56fa17ff8c864be2c8bcf9c81f8303152250df6886442a7960af0) |
| 69 | Nyeri Hills Coffee Traders | Payout | 9.3423 | [9df240e6a63839583d05d2b9a42970b7b3d10de3bdddbae31554f8252a1b3112](https://stellar.expert/explorer/testnet/tx/9df240e6a63839583d05d2b9a42970b7b3d10de3bdddbae31554f8252a1b3112) |
| 70 | Kisii Phone & Repair Centre | Payout | 1.1269 | [3b5f29a929e68b308bbc51ebdce0d5738e14af7b6675dc6d6b1ae434874e4728](https://stellar.expert/explorer/testnet/tx/3b5f29a929e68b308bbc51ebdce0d5738e14af7b6675dc6d6b1ae434874e4728) |
| 71 | Lakeside Hardware & Building Supplies | Payout | 2.4134 | [b350f66c0128d83376fd286a07efbdbcef8ce7a88730e0fa45238ffc6e2f41ee](https://stellar.expert/explorer/testnet/tx/b350f66c0128d83376fd286a07efbdbcef8ce7a88730e0fa45238ffc6e2f41ee) |
| 72 | Wanjiku Fresh Greens Ltd | Payout | 2.1615 | [9fb87f0511c1d15e0f786e9cbbbe283f2865ef1f419e1c0042c14910bd7244f5](https://stellar.expert/explorer/testnet/tx/9fb87f0511c1d15e0f786e9cbbbe283f2865ef1f419e1c0042c14910bd7244f5) |
| 73 | Machakos Uniform Tailors | Payout | 6.2307 | [45a56c4214a1d0d3ef49fc86376c4682bae6f89aad032552ed7b7b28bab87d99](https://stellar.expert/explorer/testnet/tx/45a56c4214a1d0d3ef49fc86376c4682bae6f89aad032552ed7b7b28bab87d99) |
| 74 | Rift Valley Dairy Cooperative | Payout | 2.6692 | [986ac4360cba5ba02b5d53e567132e3bbc54525e25d831f51cd247e638bd8449](https://stellar.expert/explorer/testnet/tx/986ac4360cba5ba02b5d53e567132e3bbc54525e25d831f51cd247e638bd8449) |
| 75 | Nyeri Hills Coffee Traders | Payout | 9.3423 | [53b354510f58b965886dc49e40ab0fef3e4c61f68bfaccf98efcfd8b826f220d](https://stellar.expert/explorer/testnet/tx/53b354510f58b965886dc49e40ab0fef3e4c61f68bfaccf98efcfd8b826f220d) |
| 76 | Thika Road Bakers | Payout | 3.2423 | [e5f72d2854f0171e47718b9b6a3b0afbf3ebcadd10b0edb237c1cb324e3af465](https://stellar.expert/explorer/testnet/tx/e5f72d2854f0171e47718b9b6a3b0afbf3ebcadd10b0edb237c1cb324e3af465) |
| 77 | Pwani Fresh Fish Traders | Payout | 8.3076 | [d39dda6e8e1215d99aa05e9bf81fa06db36a53e9b0b4d27a745ca7f6fc87a6b3](https://stellar.expert/explorer/testnet/tx/d39dda6e8e1215d99aa05e9bf81fa06db36a53e9b0b4d27a745ca7f6fc87a6b3) |
| 78 | Kilimani Brew House | Payout | 6.0576 | [bdddb9795a240c201c3386f73609cecf4dc7c885a5a052159af24fe82b090763](https://stellar.expert/explorer/testnet/tx/bdddb9795a240c201c3386f73609cecf4dc7c885a5a052159af24fe82b090763) |
| 79 | Eldoret Agrovet Supplies | Payout | 4.8461 | [acffab0eb730140ddfe08e89dc1e76559116027a3c377f78fbeec1f3623cf57b](https://stellar.expert/explorer/testnet/tx/acffab0eb730140ddfe08e89dc1e76559116027a3c377f78fbeec1f3623cf57b) |
| 80 | Wanjiku Fresh Greens Ltd | Payout | 2.1615 | [5098469ed5677c89a895e0d95b2195a3cc2b2bc7c7b618b58c077dc0f828a5e6](https://stellar.expert/explorer/testnet/tx/5098469ed5677c89a895e0d95b2195a3cc2b2bc7c7b618b58c077dc0f828a5e6) |
| 81 | Pwani Fresh Fish Traders | Payout | 8.3076 | [a931bc2e743a9275a64cdea77b75168c3403830341e1b5322434f199529ae1f8](https://stellar.expert/explorer/testnet/tx/a931bc2e743a9275a64cdea77b75168c3403830341e1b5322434f199529ae1f8) |
| 82 | Nyeri Hills Coffee Traders | Payout | 9.3423 | [f5588e5255241aec5501e78c79fd5959773aa4871b96ab3fe29273f13ce8572e](https://stellar.expert/explorer/testnet/tx/f5588e5255241aec5501e78c79fd5959773aa4871b96ab3fe29273f13ce8572e) |
| 83 | Lakeside Hardware & Building Supplies | Payout | 2.4134 | [e879cfd1a100ad38d8ce979f69e8f55aa7ef5b6451f9dee78fce4b98f9f7873c](https://stellar.expert/explorer/testnet/tx/e879cfd1a100ad38d8ce979f69e8f55aa7ef5b6451f9dee78fce4b98f9f7873c) |
| 84 | Machakos Uniform Tailors | Payout | 6.2307 | [86914870d347aa51d1cc5e5aa815890cdc23408f1e8de2924ceb840f288ef4fd](https://stellar.expert/explorer/testnet/tx/86914870d347aa51d1cc5e5aa815890cdc23408f1e8de2924ceb840f288ef4fd) |
| 85 | Kilimani Brew House | Payout | 6.0576 | [bdd361c46a7301fdf4029264395806bcddd553e48eb8b8244adbe6f25f19001b](https://stellar.expert/explorer/testnet/tx/bdd361c46a7301fdf4029264395806bcddd553e48eb8b8244adbe6f25f19001b) |
| 86 | Eldoret Agrovet Supplies | Payout | 4.8461 | [a68ef735cfae4e006fa643c3931a8a10d577e4a84faf8dd2c270ba8335c4df1a](https://stellar.expert/explorer/testnet/tx/a68ef735cfae4e006fa643c3931a8a10d577e4a84faf8dd2c270ba8335c4df1a) |
| 87 | Thika Road Bakers | Payout | 3.2423 | [7e8c6fefb4bac59598711b2ef7cd3f9d90fa1f176c8a615dae7eb1b8ef74eda9](https://stellar.expert/explorer/testnet/tx/7e8c6fefb4bac59598711b2ef7cd3f9d90fa1f176c8a615dae7eb1b8ef74eda9) |
| 88 | Kisii Phone & Repair Centre | Payout | 1.1269 | [792cd27a06511673f3dfd35a5f723f8f2466617822e95e2ad861b355bd7cb979](https://stellar.expert/explorer/testnet/tx/792cd27a06511673f3dfd35a5f723f8f2466617822e95e2ad861b355bd7cb979) |
| 89 | Rift Valley Dairy Cooperative | Payout | 2.6692 | [e22f4df6be6d8a6543303aae809a7d3134324e6ae136350071e6597207f1092d](https://stellar.expert/explorer/testnet/tx/e22f4df6be6d8a6543303aae809a7d3134324e6ae136350071e6597207f1092d) |
| 90 | Kisii Phone & Repair Centre | Payout | 1.1269 | [4e69d352244a2ad796c84237f222ba3905559d8ab285ef2af8de2a24c44596e8](https://stellar.expert/explorer/testnet/tx/4e69d352244a2ad796c84237f222ba3905559d8ab285ef2af8de2a24c44596e8) |
| 91 | Nyeri Hills Coffee Traders | Payout | 9.3423 | [bf35cb0af583bcf0da0f09fb3dd04d8a50fb6a0a08daf4354e4e38ab9212c177](https://stellar.expert/explorer/testnet/tx/bf35cb0af583bcf0da0f09fb3dd04d8a50fb6a0a08daf4354e4e38ab9212c177) |
| 92 | Wanjiku Fresh Greens Ltd | Payout | 2.1615 | [8cb575b56fe1d8b12c771c413c9d69e8e3d204711a11dfcc81a5c361ab113083](https://stellar.expert/explorer/testnet/tx/8cb575b56fe1d8b12c771c413c9d69e8e3d204711a11dfcc81a5c361ab113083) |
| 93 | Lakeside Hardware & Building Supplies | Payout | 2.4134 | [0b7a90c2ff235aa0390144dff1b570e1a1955f7f1101a43910e533f00109be40](https://stellar.expert/explorer/testnet/tx/0b7a90c2ff235aa0390144dff1b570e1a1955f7f1101a43910e533f00109be40) |
| 94 | Kilimani Brew House | Payout | 6.0576 | [f7a5f8cae5b68487b3e7ba33af3be34bb353d8ab440442cd4be7c843c5df0996](https://stellar.expert/explorer/testnet/tx/f7a5f8cae5b68487b3e7ba33af3be34bb353d8ab440442cd4be7c843c5df0996) |
| 95 | Thika Road Bakers | Payout | 3.2423 | [4dc4c4ef74e689939e58beca3b372ad6423db6b733af828e45fb3c9b78e85bfb](https://stellar.expert/explorer/testnet/tx/4dc4c4ef74e689939e58beca3b372ad6423db6b733af828e45fb3c9b78e85bfb) |
| 96 | Machakos Uniform Tailors | Payout | 6.2307 | [461eaf87c9c15a70c139d42450ab55c92af1609a88c2485a2cbf4473e802ba56](https://stellar.expert/explorer/testnet/tx/461eaf87c9c15a70c139d42450ab55c92af1609a88c2485a2cbf4473e802ba56) |
| 97 | Pwani Fresh Fish Traders | Payout | 8.3076 | [df65fb686df9cf994c823a86243d17e969cd71d9cbadbc9d8892bbab4a845b7d](https://stellar.expert/explorer/testnet/tx/df65fb686df9cf994c823a86243d17e969cd71d9cbadbc9d8892bbab4a845b7d) |
| 98 | Rift Valley Dairy Cooperative | Payout | 2.6692 | [db4c7bf946ac3e72b2e5919c5f279ceedd6d09314c2c15366709eca1abe0dab7](https://stellar.expert/explorer/testnet/tx/db4c7bf946ac3e72b2e5919c5f279ceedd6d09314c2c15366709eca1abe0dab7) |
| 99 | Eldoret Agrovet Supplies | Payout | 4.8461 | [9f58b92e5d08f3fbfceeff0202094a0338b4f37641f83f78a9b1a1a85e4209d1](https://stellar.expert/explorer/testnet/tx/9f58b92e5d08f3fbfceeff0202094a0338b4f37641f83f78a9b1a1a85e4209d1) |
| 100 | Nyeri Hills Coffee Traders | Payout | 9.3423 | [50b56696338d57b42b84d45ce57d8335d55d13ddbd4647257dfb8bf12061c153](https://stellar.expert/explorer/testnet/tx/50b56696338d57b42b84d45ce57d8335d55d13ddbd4647257dfb8bf12061c153) |
| 101 | Eldoret Agrovet Supplies | Payout | 4.8461 | [9577cf900744e676304be98a95c4cf7dfc3384ea97cd57ae7778dfd0f4a692b4](https://stellar.expert/explorer/testnet/tx/9577cf900744e676304be98a95c4cf7dfc3384ea97cd57ae7778dfd0f4a692b4) |
| 102 | Machakos Uniform Tailors | Payout | 6.2307 | [817e0c8f7d63656fd21524a035d4cd1ddc30c6200bc9a9fc837e281f2c9c249d](https://stellar.expert/explorer/testnet/tx/817e0c8f7d63656fd21524a035d4cd1ddc30c6200bc9a9fc837e281f2c9c249d) |
| 103 | Kilimani Brew House | Payout | 6.0576 | [c496d01cc4ecd3aa56c58f2d69306c9c1903ff05d2e7711fae89b59174b5f1bd](https://stellar.expert/explorer/testnet/tx/c496d01cc4ecd3aa56c58f2d69306c9c1903ff05d2e7711fae89b59174b5f1bd) |
| 104 | Kisii Phone & Repair Centre | Payout | 1.1269 | [1c2aa52b54bce5978ba4964a3f1181dd7630bb8a0b2beb659f34ab0a517bae45](https://stellar.expert/explorer/testnet/tx/1c2aa52b54bce5978ba4964a3f1181dd7630bb8a0b2beb659f34ab0a517bae45) |
| 105 | Wanjiku Fresh Greens Ltd | Payout | 2.1615 | [f057c11a5deef7c00e772f92bf10e7e7dca77429268e0731cd52d1ace7685a4a](https://stellar.expert/explorer/testnet/tx/f057c11a5deef7c00e772f92bf10e7e7dca77429268e0731cd52d1ace7685a4a) |
| 106 | Rift Valley Dairy Cooperative | Payout | 2.6692 | [8aebf3907900c22480c3a5486933033ec2620d4ab496670711e97c9843175ea6](https://stellar.expert/explorer/testnet/tx/8aebf3907900c22480c3a5486933033ec2620d4ab496670711e97c9843175ea6) |
| 107 | Lakeside Hardware & Building Supplies | Payout | 2.4134 | [775997fb9cd08bdd7fc6707435426225f5c5ba6ddbef05d5ebf0317d1d3614ad](https://stellar.expert/explorer/testnet/tx/775997fb9cd08bdd7fc6707435426225f5c5ba6ddbef05d5ebf0317d1d3614ad) |
| 108 | Pwani Fresh Fish Traders | Payout | 8.3076 | [e1c6ae5c8e1e9fe7b45374fa7f0bdb41ad198983174b5d18f4756af4b4b98ab0](https://stellar.expert/explorer/testnet/tx/e1c6ae5c8e1e9fe7b45374fa7f0bdb41ad198983174b5d18f4756af4b4b98ab0) |
| 109 | Thika Road Bakers | Payout | 3.2423 | [386ca66730837adf95b9dae5538e559cb88c3b598d5bf13d44c14a12e2dfa6a2](https://stellar.expert/explorer/testnet/tx/386ca66730837adf95b9dae5538e559cb88c3b598d5bf13d44c14a12e2dfa6a2) |
| 110 | Rift Valley Dairy Cooperative | Payout | 2.6692 | [38201b857222c3085ef730b3b5d98ad1a81b6ee0ffcd59abc2eae23aec3fcf3c](https://stellar.expert/explorer/testnet/tx/38201b857222c3085ef730b3b5d98ad1a81b6ee0ffcd59abc2eae23aec3fcf3c) |
| 111 | Kilimani Brew House | Payout | 6.0576 | [df10e1eeea32cc158eea0e34783b123db5e5d6558d9509a65f10a4d1cc5d3f85](https://stellar.expert/explorer/testnet/tx/df10e1eeea32cc158eea0e34783b123db5e5d6558d9509a65f10a4d1cc5d3f85) |
| 112 | Pwani Fresh Fish Traders | Payout | 8.3076 | [7be6baefd1843628b530ada46174e72cc0ed37de19cdcc245acb5f3625b64a32](https://stellar.expert/explorer/testnet/tx/7be6baefd1843628b530ada46174e72cc0ed37de19cdcc245acb5f3625b64a32) |
| 113 | Lakeside Hardware & Building Supplies | Payout | 2.4134 | [71d6873ff1958b9a5d05aa5f8d95292ad9d697e56992e80bb2f727dd04314982](https://stellar.expert/explorer/testnet/tx/71d6873ff1958b9a5d05aa5f8d95292ad9d697e56992e80bb2f727dd04314982) |
| 114 | Eldoret Agrovet Supplies | Payout | 4.8461 | [1a2f1151a39d6b7ade9527968aca05a5177e5c88473d2a63b39e968e2b7834e3](https://stellar.expert/explorer/testnet/tx/1a2f1151a39d6b7ade9527968aca05a5177e5c88473d2a63b39e968e2b7834e3) |
| 115 | Machakos Uniform Tailors | Payout | 6.2307 | [79d4960fd936e3c6f632ba595eede04c21b798d553eedd14dcc24fb3b003a6a6](https://stellar.expert/explorer/testnet/tx/79d4960fd936e3c6f632ba595eede04c21b798d553eedd14dcc24fb3b003a6a6) |
| 116 | Wanjiku Fresh Greens Ltd | Payout | 2.1615 | [95347c252ab7e7ec82361f4228e46785367f24aa3696aaa318e78eb0a305b51a](https://stellar.expert/explorer/testnet/tx/95347c252ab7e7ec82361f4228e46785367f24aa3696aaa318e78eb0a305b51a) |
| 117 | Nyeri Hills Coffee Traders | Payout | 9.3423 | [8f1e67004dc596c3b3b2e0cfc35c3b13f69bf221dd121c63e41364b9f2ddee74](https://stellar.expert/explorer/testnet/tx/8f1e67004dc596c3b3b2e0cfc35c3b13f69bf221dd121c63e41364b9f2ddee74) |
| 118 | Kisii Phone & Repair Centre | Payout | 1.1269 | [ca0aa438795f5a7ff2476768c708a037d08adcad492f0199b0027ff67c60dfa1](https://stellar.expert/explorer/testnet/tx/ca0aa438795f5a7ff2476768c708a037d08adcad492f0199b0027ff67c60dfa1) |
| 119 | Thika Road Bakers | Payout | 3.2423 | [ec8e444cdc197e23ad94d22c04f4c8203c69d94070d620cc60635525eb8ce76b](https://stellar.expert/explorer/testnet/tx/ec8e444cdc197e23ad94d22c04f4c8203c69d94070d620cc60635525eb8ce76b) |
| 120 | Kisii Phone & Repair Centre | Payout | 1.1269 | [5f55e85efb01c6a59e7043a7c14bff1b495ccf4fe69f94c7050eef75ddded12d](https://stellar.expert/explorer/testnet/tx/5f55e85efb01c6a59e7043a7c14bff1b495ccf4fe69f94c7050eef75ddded12d) |
| 121 | Pwani Fresh Fish Traders | Payout | 8.3076 | [bd2912e6b53f16880d9f51833ba1eb480eee4b9223a6e039f037a86122b41e8c](https://stellar.expert/explorer/testnet/tx/bd2912e6b53f16880d9f51833ba1eb480eee4b9223a6e039f037a86122b41e8c) |
| 122 | Thika Road Bakers | Payout | 3.2423 | [9005fafb51a6318b89cb2856480e4e21214c22e7b7019a0612bfb69c8fbc06b7](https://stellar.expert/explorer/testnet/tx/9005fafb51a6318b89cb2856480e4e21214c22e7b7019a0612bfb69c8fbc06b7) |
| 123 | Rift Valley Dairy Cooperative | Payout | 2.6692 | [7f6fa1fd15cef63ecb9a830b62db5eb11c536f1189164727906dcae8f7215a6d](https://stellar.expert/explorer/testnet/tx/7f6fa1fd15cef63ecb9a830b62db5eb11c536f1189164727906dcae8f7215a6d) |
| 124 | Eldoret Agrovet Supplies | Payout | 4.8461 | [b412ac34a525aa7ef62bff3b34de7a87fd5c0aaf13f9bd1acbd7f31224feb7e2](https://stellar.expert/explorer/testnet/tx/b412ac34a525aa7ef62bff3b34de7a87fd5c0aaf13f9bd1acbd7f31224feb7e2) |
| 125 | Lakeside Hardware & Building Supplies | Payout | 2.4134 | [bb64fb30e7babbd3ae4df6a4a943754b2c02249aa3a3850b64a74bae61a6cc06](https://stellar.expert/explorer/testnet/tx/bb64fb30e7babbd3ae4df6a4a943754b2c02249aa3a3850b64a74bae61a6cc06) |
| 126 | Kilimani Brew House | Payout | 6.0576 | [0eeb97676041c458ab39270187e32cae65ff44d84763a50891a827128b0d374e](https://stellar.expert/explorer/testnet/tx/0eeb97676041c458ab39270187e32cae65ff44d84763a50891a827128b0d374e) |
| 127 | Machakos Uniform Tailors | Payout | 6.2307 | [c651a5a34dfc0cf1841959d981b2d0953c450594a0f7313d2f57fb1dbdde513b](https://stellar.expert/explorer/testnet/tx/c651a5a34dfc0cf1841959d981b2d0953c450594a0f7313d2f57fb1dbdde513b) |
| 128 | Nyeri Hills Coffee Traders | Payout | 9.3423 | [81ad87667392b9f149739127a5bf39337f05d87ee20d7af92798fddaf86c6027](https://stellar.expert/explorer/testnet/tx/81ad87667392b9f149739127a5bf39337f05d87ee20d7af92798fddaf86c6027) |
| 129 | Wanjiku Fresh Greens Ltd | Payout | 2.1615 | [1723a30e5de9499012907812e975e3bf1380d687147b5c0af9e66d28f111b8b7](https://stellar.expert/explorer/testnet/tx/1723a30e5de9499012907812e975e3bf1380d687147b5c0af9e66d28f111b8b7) |
| 130 | Wanjiku Fresh Greens Ltd | Payout | 2.1615 | [8bacc1fc919491591eb66b748a2efed577029d527bdbcadb6dcd6d0e97d17c66](https://stellar.expert/explorer/testnet/tx/8bacc1fc919491591eb66b748a2efed577029d527bdbcadb6dcd6d0e97d17c66) |
| 131 | Pwani Fresh Fish Traders | Payout | 8.3076 | [0a9a798e122d12bee56e2ee10dd0d175f2233a6463b0f158d32231645a0e8d6e](https://stellar.expert/explorer/testnet/tx/0a9a798e122d12bee56e2ee10dd0d175f2233a6463b0f158d32231645a0e8d6e) |
| 132 | Kisii Phone & Repair Centre | Payout | 1.1269 | [6f3f34d902bb29eabf86ea55e06ba279d16063d9c465063ceec9cd5212d20e84](https://stellar.expert/explorer/testnet/tx/6f3f34d902bb29eabf86ea55e06ba279d16063d9c465063ceec9cd5212d20e84) |
| 133 | Rift Valley Dairy Cooperative | Payout | 2.6692 | [b2f9fcddf7f3cd162935a7245df62267d8dd7dc6203708af039700788c0f2a6c](https://stellar.expert/explorer/testnet/tx/b2f9fcddf7f3cd162935a7245df62267d8dd7dc6203708af039700788c0f2a6c) |
| 134 | Thika Road Bakers | Payout | 3.2423 | [13d50216dcea302411a28e265461694b67fbc93d1acb3fad9532fa7ebdd20b1d](https://stellar.expert/explorer/testnet/tx/13d50216dcea302411a28e265461694b67fbc93d1acb3fad9532fa7ebdd20b1d) |
| 135 | Kilimani Brew House | Payout | 6.0576 | [4a2b5ded17a9897a88a6a10774fd48c84d86ab3fbfbabdf21c56a5ae2f44480f](https://stellar.expert/explorer/testnet/tx/4a2b5ded17a9897a88a6a10774fd48c84d86ab3fbfbabdf21c56a5ae2f44480f) |
| 136 | Eldoret Agrovet Supplies | Payout | 4.8461 | [ea7b118fd158dcfc638669e5b60989ac1954423528f49d402e314db9cc8775af](https://stellar.expert/explorer/testnet/tx/ea7b118fd158dcfc638669e5b60989ac1954423528f49d402e314db9cc8775af) |
| 137 | Machakos Uniform Tailors | Payout | 6.2307 | [72fbeb6d689bf80abb1819047250fef74688584469a68e644a73424b4a58e3d5](https://stellar.expert/explorer/testnet/tx/72fbeb6d689bf80abb1819047250fef74688584469a68e644a73424b4a58e3d5) |
| 138 | Nyeri Hills Coffee Traders | Payout | 9.3423 | [df47b0efa90ecfd4c36b1be608ded1707620dfeec1c9ae0db958b9f37c552c25](https://stellar.expert/explorer/testnet/tx/df47b0efa90ecfd4c36b1be608ded1707620dfeec1c9ae0db958b9f37c552c25) |
| 139 | Lakeside Hardware & Building Supplies | Payout | 2.4134 | [460f37c0a2802c5357df99fdf1d0fc56f65f9956821ddba3ae281e7433c9fdc9](https://stellar.expert/explorer/testnet/tx/460f37c0a2802c5357df99fdf1d0fc56f65f9956821ddba3ae281e7433c9fdc9) |
