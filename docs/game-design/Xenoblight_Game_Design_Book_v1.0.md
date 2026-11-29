---
title: Xenoblight Game Design Book
version: 1.0
date: 2026-11-29
language: th
---

# เกี่ยวกับเอกสารนี้ {#about .front}

เอกสารนี้รวบรวมกฎของเกม ค่าการออกแบบ สมดุล และภาพอ้างอิงของ **Xenoblight** จากโปรเจกต์เกมปัจจุบัน (ณ วันที่ 2026-11-29) เป็นภาษาไทย โดยคงชื่อและศัพท์ในเกมเป็นภาษาอังกฤษ ตัวเลขทุกตัวมาจากข้อมูลในเกมจริง ไม่มีการคิดค่าขึ้นใหม่

**ป้ายสถานะที่ใช้ในเล่ม**

| ป้าย | ความหมาย |
| --- | --- |
| [Implemented] | มีอยู่และทำงานในเกมแล้ว |
| [Proposed] | มีค่าในเกมแล้ว แต่เป็นค่าเสนอ/ชั่วคราว ยังไม่ยืนยันการออกแบบ |
| [Planned] | วางแผนไว้แต่ยังไม่มีในเกม |
| [ยังไม่ได้กำหนด] | ยังไม่มีการตัดสินใจด้านการออกแบบ |

> ขอบเขต: เล่มนี้ไม่รวมคำอธิบายระบบ Tutorial และลำดับ Tutorial Quest ทั้งหมด และยังไม่มีบท Quest

## ประวัติเวอร์ชัน (Version History)

| เวอร์ชัน | วันที่ | เพิ่ม | แก้ไข | ลบ | การเปลี่ยนสมดุล |
| --- | --- | --- | --- | --- | --- |
| 1.0 | 2026-11-29 | ฉบับแรก: ครบ 15 บทจากโค้ดและ asset ปัจจุบัน | - | - | - |

# ภาพรวมเกมและฉากโลก {#overview}

## ภาพรวม

| หัวข้อ | รายละเอียด | สถานะ |
| --- | --- | --- |
| ประเภท | Isometric pixel-art MMORPG แนว Dark Fantasy | [Implemented] |
| แพลตฟอร์ม | PC (เมาส์ + คีย์บอร์ด) เป็นหลัก และโหมดสัมผัสบนมือถือแนวนอน | [Implemented] |
| มุมมอง | Isometric 2:1 ช่องพื้น 64 × 32 px | [Implemented] |
| ภาษา | ไทย / English | [Implemented] |
| ผู้เล่นหลายคน (Online) | ยังไม่มีระบบออนไลน์ | [ยังไม่ได้กำหนด] |

## Core Loop

- สร้างตัวละคร (เพศ ทรงผม สีผม) แล้วเริ่มเป็น **Drifter** ที่ Ashen Crossroads
- ล่ามอนสเตอร์ตามโซน → ได้ EXP และ Gold → เลเวลขึ้น ได้แต้ม Status 3 แต้ม และแต้ม Passive 1 แต้ม
- สวมอุปกรณ์ เรียนสกิลจากคัมภีร์ (Skill Scroll) และใช้ Auto Play ช่วยล่า
- ถึง Lv.10 เดินทางผ่านประตูมิติไป **Dawnkeep** แล้วเปลี่ยนคลาสเป็น **Vanguard** กับ Vanguard Instructor

## ฉากโลก

โลกของ Xenoblight เปลี่ยนไปเมื่อ **5 ปีก่อน** มีสิ่งมีชีวิตหน้าตาประหลาดขี่ยานแปลก ๆ ลอยลงมาจากฟ้า หลังจากนั้นสิ่งมีชีวิตต่าง ๆ กลายพันธุ์ (Mutant) ผู้เล่นคือ **คนเร่ร่อน (Drifter)** ที่จำอดีตของตัวเองไม่ได้และหลงเข้ามาในเมืองร้าง

| สถานที่ | คำอธิบาย | สถานะ |
| --- | --- | --- |
| Ashen Crossroads | เมืองยุคกลางที่พังทลาย เต็มไปด้วยสัตว์กลายพันธุ์ ทางผ่านไปยังประตูเมือง Dawnkeep | [Implemented] |
| Dawnkeep | "ป้อมปราการแรกแห่งอาณาจักร Rosencrown" เมืองป้อมที่เสียหายจากภัยพิบัติ หนึ่งในหกเมืองเล็ก และเป็นเมืองของ Vanguard | [Implemented] |
| อาณาจักร Rosencrown | ถูกกล่าวถึงในบทสนทนาเท่านั้น | [ยังไม่ได้กำหนด] |
| เมืองเล็กอีก 5 เมือง | มีแค่ในแนวคิด ยังไม่มีชื่อหรือแผนที่ | [Planned] |
| ต้นกำเนิดของผู้รุกรานจากฟ้า | - | [ยังไม่ได้กำหนด] |

![ลานน้ำพุ Dawnkeep (ภาพจากเกม)](assets/maps/dawnkeep_plaza.png){width=100%}

# คลาสตัวละครและการปรับแต่ง {#classes}

## คลาสในเกม

| คลาส | Tier | เลเวลเริ่ม | เลเวลสูงสุด | อาวุธ | ชุด | Passive Tree | สถานะ |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Drifter | 0 (คลาสเริ่มต้น) | 1 | 10 | Dagger | Drifter | Drifter (10 โหนด) | [Implemented] |
| Vanguard | 1 | 10 | 50 | Greatsword, Sword & Shield | Vanguard | Vanguard (64 โหนด) | [Implemented] |

![Drifter (ชาย)](assets/characters/drifter/male_mohawk_blonde.png){scale=3} ![Drifter (หญิง)](assets/characters/drifter/female_straight_bangs_blonde.png){scale=3} ![Vanguard (ชาย)](assets/characters/vanguard/male_mohawk_blonde.png){scale=3} ![Vanguard (หญิง)](assets/characters/vanguard/female_straight_bangs_blonde.png){scale=3}

## การเปลี่ยนคลาส (Class Change)

| หัวข้อ | ค่า | สถานะ |
| --- | --- | --- |
| เส้นทาง | Drifter → Vanguard | [Implemented] |
| เงื่อนไข | Drifter เลเวล 10 | [Implemented] |
| NPC | Vanguard Instructor ที่ลานน้ำพุ Dawnkeep (47, 51) | [Implemented] |
| ของที่ได้รับ (ครั้งเดียว) | ดาบและโล่ไม้, ดาบใหญ่เหล็ก, เกราะ Vanguard | [Implemented] |
| แต้ม Passive | +10 แต้มสำหรับ Vanguard Tree | [Implemented] |
| สิ่งที่คงอยู่ | เลเวล EXP แต้ม Status กระเป๋า สกิลที่เรียนแล้ว | [Implemented] |
| ภารกิจเปลี่ยนคลาส / เมนูเปลี่ยนคลาส | ไม่มี (คุยสั้น ๆ กับ NPC) | [ยังไม่ได้กำหนด] |

## การปรับแต่งตัวละคร

| ตัวเลือก | ค่า | สถานะ |
| --- | --- | --- |
| เพศ | ชาย / หญิง | [Implemented] |
| ทรงผม (ชาย) | 6 แบบ | [Implemented] |
| ทรงผม (หญิง) | 7 แบบ | [Implemented] |
| สีผม | 5 สี (หัวโล้นไม่มีสี) | [Implemented] |
| ชุด | ตามคลาส (Drifter / Vanguard) เลือกเองไม่ได้ | [Implemented] |
| จำนวนรูปลักษณ์ทั้งหมด | ชาย 26 + หญิง 31 = 57 แบบ ต่อคลาส | [Implemented] |
| สีผิว / ใบหน้า | - | [ยังไม่ได้กำหนด] |

## ท่าต่อสู้ของ Vanguard

Vanguard มีท่ายืนต่อสู้ (Combat Stance) แยกตามอาวุธ และท่าร่ายบัฟร่วม (Cast) 8 เฟรม × 100 ms ที่ส่งผลบนเฟรมที่ 5

![Greatsword Stance](assets/characters/vanguard/male_greatsword_combat_stance.png){scale=3} ![Sword & Shield Stance](assets/characters/vanguard/male_sword_shield_combat_stance.png){scale=3} ![Greatsword Cast (เฟรม 5)](assets/characters/vanguard/male_greatsword_cast_frame5.png){scale=3} ![Sword & Shield Cast (เฟรม 5)](assets/characters/vanguard/male_sword_shield_cast_frame5.png){scale=3}

![Greatsword Stance (หญิง)](assets/characters/vanguard/female_greatsword_combat_stance.png){scale=3} ![Sword & Shield Stance (หญิง)](assets/characters/vanguard/female_sword_shield_combat_stance.png){scale=3} ![Greatsword Cast (หญิง)](assets/characters/vanguard/female_greatsword_cast_frame5.png){scale=3} ![Sword & Shield Cast (หญิง)](assets/characters/vanguard/female_sword_shield_cast_frame5.png){scale=3}

# ทรงผมและสีผม {#hair}

## สีผม

| สี | ชื่อไทย | ตัวอย่าง | รหัสสี |
| --- | --- | --- | --- |
| Blonde | บรอนด์ | {swatch=#b09c74} | #b09c74 |
| Black | ดำ | {swatch=#26252b} | #26252b |
| Silver | เงิน/ขาว | {swatch=#c3c3c9} | #c3c3c9 |
| Brown | น้ำตาล | {swatch=#5c4637} | #5c4637 |
| Red | แดง | {swatch=#7a3c35} | #7a3c35 |

## ทรงผมชาย (ชุด Drifter)

| ทรงผม | บรอนด์ | ดำ | เงิน/ขาว | น้ำตาล | แดง |
| --- | --- | --- | --- | --- | --- |
| หัวโล้น | ![](assets/characters/drifter/male_bald_none.png){scale=1} | - | - | - | - |
| โมฮอว์ก | ![](assets/characters/drifter/male_mohawk_blonde.png){scale=1} | ![](assets/characters/drifter/male_mohawk_black.png){scale=1} | ![](assets/characters/drifter/male_mohawk_silver.png){scale=1} | ![](assets/characters/drifter/male_mohawk_brown.png){scale=1} | ![](assets/characters/drifter/male_mohawk_red.png){scale=1} |
| แสกปัด | ![](assets/characters/drifter/male_side_swept_blonde.png){scale=1} | ![](assets/characters/drifter/male_side_swept_black.png){scale=1} | ![](assets/characters/drifter/male_side_swept_silver.png){scale=1} | ![](assets/characters/drifter/male_side_swept_brown.png){scale=1} | ![](assets/characters/drifter/male_side_swept_red.png){scale=1} |
| แสกกลาง | ![](assets/characters/drifter/male_middle_part_blonde.png){scale=1} | ![](assets/characters/drifter/male_middle_part_black.png){scale=1} | ![](assets/characters/drifter/male_middle_part_silver.png){scale=1} | ![](assets/characters/drifter/male_middle_part_brown.png){scale=1} | ![](assets/characters/drifter/male_middle_part_red.png){scale=1} |
| ปัดหลัง | ![](assets/characters/drifter/male_slicked_back_blonde.png){scale=1} | ![](assets/characters/drifter/male_slicked_back_black.png){scale=1} | ![](assets/characters/drifter/male_slicked_back_silver.png){scale=1} | ![](assets/characters/drifter/male_slicked_back_brown.png){scale=1} | ![](assets/characters/drifter/male_slicked_back_red.png){scale=1} |
| ผมยาวแสกกลาง | ![](assets/characters/drifter/male_long_middle_part_blonde.png){scale=1} | ![](assets/characters/drifter/male_long_middle_part_black.png){scale=1} | ![](assets/characters/drifter/male_long_middle_part_silver.png){scale=1} | ![](assets/characters/drifter/male_long_middle_part_brown.png){scale=1} | ![](assets/characters/drifter/male_long_middle_part_red.png){scale=1} |

## ทรงผมหญิง (ชุด Drifter)

| ทรงผม | บรอนด์ | ดำ | เงิน/ขาว | น้ำตาล | แดง |
| --- | --- | --- | --- | --- | --- |
| หัวโล้น | ![](assets/characters/drifter/female_bald_none.png){scale=1} | - | - | - | - |
| หน้าม้าตรง | ![](assets/characters/drifter/female_straight_bangs_blonde.png){scale=1} | ![](assets/characters/drifter/female_straight_bangs_black.png){scale=1} | ![](assets/characters/drifter/female_straight_bangs_silver.png){scale=1} | ![](assets/characters/drifter/female_straight_bangs_brown.png){scale=1} | ![](assets/characters/drifter/female_straight_bangs_red.png){scale=1} |
| บ็อบ | ![](assets/characters/drifter/female_bob_blonde.png){scale=1} | ![](assets/characters/drifter/female_bob_black.png){scale=1} | ![](assets/characters/drifter/female_bob_silver.png){scale=1} | ![](assets/characters/drifter/female_bob_brown.png){scale=1} | ![](assets/characters/drifter/female_bob_red.png){scale=1} |
| หางม้า | ![](assets/characters/drifter/female_ponytail_blonde.png){scale=1} | ![](assets/characters/drifter/female_ponytail_black.png){scale=1} | ![](assets/characters/drifter/female_ponytail_silver.png){scale=1} | ![](assets/characters/drifter/female_ponytail_brown.png){scale=1} | ![](assets/characters/drifter/female_ponytail_red.png){scale=1} |
| สองมวย | ![](assets/characters/drifter/female_twin_buns_blonde.png){scale=1} | ![](assets/characters/drifter/female_twin_buns_black.png){scale=1} | ![](assets/characters/drifter/female_twin_buns_silver.png){scale=1} | ![](assets/characters/drifter/female_twin_buns_brown.png){scale=1} | ![](assets/characters/drifter/female_twin_buns_red.png){scale=1} |
| ลอนฟู | ![](assets/characters/drifter/female_fluffy_curls_blonde.png){scale=1} | ![](assets/characters/drifter/female_fluffy_curls_black.png){scale=1} | ![](assets/characters/drifter/female_fluffy_curls_silver.png){scale=1} | ![](assets/characters/drifter/female_fluffy_curls_brown.png){scale=1} | ![](assets/characters/drifter/female_fluffy_curls_red.png){scale=1} |
| ยาวตรงแสกข้าง | ![](assets/characters/drifter/female_long_side_part_blonde.png){scale=1} | ![](assets/characters/drifter/female_long_side_part_black.png){scale=1} | ![](assets/characters/drifter/female_long_side_part_silver.png){scale=1} | ![](assets/characters/drifter/female_long_side_part_brown.png){scale=1} | ![](assets/characters/drifter/female_long_side_part_red.png){scale=1} |

> ทรงผม "หัวเกรียน" (buzz_cut) มีในรายการของเกม แต่ยังไม่เปิดให้เลือกตอนสร้างตัวละคร [ยังไม่ได้กำหนด]

## ตัวอย่างรูปลักษณ์ Vanguard

![โมฮอว์ก / บรอนด์](assets/characters/vanguard/male_mohawk_blonde.png){scale=2} ![แสกปัด / ดำ](assets/characters/vanguard/male_side_swept_black.png){scale=2} ![แสกกลาง / เงิน/ขาว](assets/characters/vanguard/male_middle_part_silver.png){scale=2} ![ปัดหลัง / น้ำตาล](assets/characters/vanguard/male_slicked_back_brown.png){scale=2} ![ผมยาวแสกกลาง / แดง](assets/characters/vanguard/male_long_middle_part_red.png){scale=2}

![หน้าม้าตรง / บรอนด์](assets/characters/vanguard/female_straight_bangs_blonde.png){scale=2} ![บ็อบ / ดำ](assets/characters/vanguard/female_bob_black.png){scale=2} ![หางม้า / เงิน/ขาว](assets/characters/vanguard/female_ponytail_silver.png){scale=2} ![สองมวย / น้ำตาล](assets/characters/vanguard/female_twin_buns_brown.png){scale=2} ![ลอนฟู / แดง](assets/characters/vanguard/female_fluffy_curls_red.png){scale=2} ![ยาวตรงแสกข้าง / บรอนด์](assets/characters/vanguard/female_long_side_part_blonde.png){scale=2}

# ค่าสถานะหลัก ค่าสถานะรอง และการเลื่อนเลเวล {#stats}

## ค่าสถานะหลัก (Primary Stats)

ทุกค่าเริ่มที่ 1 สูงสุด 99 ได้ **3 แต้มต่อเลเวล** (ตั้งแต่ Lv.2) เพิ่ม 1 ค่าใช้ 1 แต้ม ทุกคลาสใช้กฎเดียวกัน [Implemented]

| ค่าสถานะ | ผลต่อ 1 แต้ม | สถานะ |
| --- | --- | --- |
| STR | Melee ATK +0.5 | [Implemented] |
| AGI | FLEE +0.5, ASPD | [Implemented] |
| VIT | Max HP +6, DEF +0.25, MDEF +0.25 | [Implemented] |
| INT | MATK +0.5, Max SP +1 | [Implemented] |
| DEX | Ranged ATK +0.5, HIT +1, ASPD | [Implemented] |
| LUK | Critical Rate +0.1%, Material Find +0.05% | [Implemented] |

## ค่าสถานะรอง (Derived Stats)

| ค่า | การใช้งานในการต่อสู้ | สถานะ |
| --- | --- | --- |
| Max HP / Max SP | พลังชีวิต / พลังที่ใช้ร่ายสกิล | [Implemented] |
| Melee ATK | ความเสียหายโจมตีปกติและสกิล | [Implemented] |
| DEF | ลบออกจากความเสียหายที่ได้รับ | [Implemented] |
| HIT / FLEE | โอกาสโจมตีโดน (+2 ต่อเลเวลอัตโนมัติทั้งคู่) | [Implemented] |
| ASPD | ความเร็วโจมตี | [Implemented] |
| Critical Rate / Critical Damage | โอกาสคริติคอล / ตัวคูณความเสียหาย | [Implemented] |
| Ranged ATK, MATK, MDEF, Material Find | คำนวณและแสดงผลแล้ว แต่ยังไม่มีผลในการต่อสู้ | [ยังไม่ได้กำหนด] |

![หน้าต่าง Status (T)](assets/screens/ui_status_window.png){width=75%}

## ASPD

ระยะห่างระหว่างการโจมตี = 20 × (81 − ASPD) ms, ASPD สูงสุด 74 เช่น ASPD 11 = 1,400 ms [Implemented]

## ตาราง EXP

EXP ต่อเลเวลของ Lv.1–9 กำหนดเป็นค่าคงที่ (รวม 3,800 EXP ถึง Lv.10) ตั้งแต่ Lv.10 ใช้สูตร 25 × Lv^1.5 (ปัดเป็นจำนวนเต็ม) [Implemented]

| Lv | EXP ถึงเลเวลถัดไป | EXP สะสม (ถึงเลเวลถัดไป) | Lv | EXP ถึงเลเวลถัดไป | EXP สะสม (ถึงเลเวลถัดไป) |
| --- | --- | --- | --- | --- | --- |
| 1 | 80 | 80 | 26 | 3,314 | 37,165 |
| 2 | 110 | 190 | 27 | 3,507 | 40,672 |
| 3 | 140 | 330 | 28 | 3,704 | 44,376 |
| 4 | 180 | 510 | 29 | 3,904 | 48,280 |
| 5 | 220 | 730 | 30 | 4,108 | 52,388 |
| 6 | 260 | 990 | 31 | 4,315 | 56,703 |
| 7 | 310 | 1,300 | 32 | 4,525 | 61,228 |
| 8 | 1,000 | 2,300 | 33 | 4,739 | 65,967 |
| 9 | 1,500 | 3,800 | 34 | 4,956 | 70,923 |
| 10 | 791 | 4,591 | 35 | 5,177 | 76,100 |
| 11 | 912 | 5,503 | 36 | 5,400 | 81,500 |
| 12 | 1,039 | 6,542 | 37 | 5,627 | 87,127 |
| 13 | 1,172 | 7,714 | 38 | 5,856 | 92,983 |
| 14 | 1,310 | 9,024 | 39 | 6,089 | 99,072 |
| 15 | 1,452 | 10,476 | 40 | 6,325 | 105,397 |
| 16 | 1,600 | 12,076 | 41 | 6,563 | 111,960 |
| 17 | 1,752 | 13,828 | 42 | 6,805 | 118,765 |
| 18 | 1,909 | 15,737 | 43 | 7,049 | 125,814 |
| 19 | 2,070 | 17,807 | 44 | 7,297 | 133,111 |
| 20 | 2,236 | 20,043 | 45 | 7,547 | 140,658 |
| 21 | 2,406 | 22,449 | 46 | 7,800 | 148,458 |
| 22 | 2,580 | 25,029 | 47 | 8,055 | 156,513 |
| 23 | 2,758 | 27,787 | 48 | 8,314 | 164,827 |
| 24 | 2,939 | 30,726 | 49 | 8,575 | 173,402 |
| 25 | 3,125 | 33,851 |  |  |  |

## เลเวลสูงสุดและแต้ม

| หัวข้อ | Drifter | Vanguard | สถานะ |
| --- | --- | --- | --- |
| เลเวลสูงสุดของคลาส | 10 | 50 | [Implemented] |
| แต้ม Status | 3 ต่อเลเวล | 3 ต่อเลเวล | [Implemented] |
| แต้ม Passive | 1 ต่อเลเวล (สูงสุด 10) | 10 เมื่อเปลี่ยนคลาส + 1 ต่อเลเวล Lv.11–50 (รวม 50) | [Implemented] |
| การเติบโตอัตโนมัติต่อเลเวล | HIT +2, FLEE +2 | HIT +2, FLEE +2 | [Implemented] |
| เลเวลเกิน 50 / คลาสขั้นถัดไป | - | - | [ยังไม่ได้กำหนด] |

# Base Status ของคลาสและอาวุธที่ใช้ได้ {#base-status}

## Base Status

| ค่า | Drifter | Vanguard |
| --- | --- | --- |
| Max HP | 100 | 480 |
| Max SP | 20 | 75 |
| Melee ATK | 6 | 30 |
| Ranged ATK | 6 | 18 |
| MATK | 6 | 18 |
| DEF | 1 | 15 |
| MDEF | 0.5 | 6 |
| HIT (Lv.1) | 104 | 106 |
| FLEE (Lv.1) | 103 | 103 |
| Critical Rate | 5% | 5% |
| Critical Damage | 150% | 150% |

> Base Status ของ Vanguard ใช้ตามเอกสารออกแบบ V3 แต่ยังเป็นค่าชั่วคราว: ความอึดสูงกว่า Drifter ราว 4.5 เท่า มากกว่าที่ตั้งใจไว้ ("แข็งแกร่งขึ้นเล็กน้อยหลังเปลี่ยนคลาส") [Proposed]

## ASPD พื้นฐานตามอาวุธ

| คลาส | อาวุธ | ASPD พื้นฐาน | ระยะห่างการโจมตี |
| --- | --- | --- | --- |
| Drifter | มือเปล่า | 11 | 1400 ms |
| Drifter | Dagger | 11 | 1400 ms |
| Vanguard | มือเปล่า | 12 | 1380 ms |
| Vanguard | Greatsword | 12 | 1380 ms |
| Vanguard | Sword & Shield | 15 | 1320 ms |

## อาวุธที่ใช้ได้

| ประเภทอาวุธ | Drifter | Vanguard | สกิลที่ต้องใช้อาวุธนี้ |
| --- | --- | --- | --- |
| Dagger | ✓ | - | Power Thrust (โจมตีด้วยท่าแทงมีด) |
| Greatsword | - | ✓ | Cleaving Strike, Crescent Slash, Earthshatter |
| Sword & Shield | - | ✓ | Shield Bash, Sword Tempest, Shield Shockwave, Retaliation |

> Vanguard ที่ไม่ได้ถืออาวุธใช้ ASPD 12 และยังไม่มีท่าโจมตีมือเปล่าของ Vanguard [ยังไม่ได้กำหนด]

# Active Skills, Skill Scaling และ VFX {#skills}

## Drifter

| ไอคอน | สกิล | ประเภท | ผล | SP | Cooldown | เรียนจาก | สถานะ |
| --- | --- | --- | --- | --- | --- | --- | --- |
| ![](assets/skills/drifter_lv1.png){scale=1} | Power Thrust (ทิ่มสุดแรง) | โจมตีเป้าหมายเดียว | 200% ATK | 5 | 3 วินาที | คัมภีร์ทิ่มสุดแรง | [Implemented] |
| ![](assets/skills/drifter_heal.png){scale=1} | Heal (ฟื้นฟู) | ฟื้นฟูตัวเอง | ฟื้น HP 30% ของ Max HP | 15 | 30 วินาที | คัมภีร์ฟื้นฟู | [Implemented] |

![VFX Power Thrust](assets/vfx/power_thrust_red_stab.png){scale=3} ![VFX Heal (ใช้ร่วมกับสกิลฟื้น HP ทุกสกิล)](assets/vfx/heal_green.png){scale=3} ![VFX Impact (โดนโจมตี)](assets/vfx/impact.png){scale=3}

## Vanguard

Vanguard มี 8 สกิล ระดับสกิล 1–5 [Implemented] แต่ **ยังไม่มีวิธีเรียนสกิล Vanguard ในเกมปกติ** (ไม่มีคัมภีร์และ Skill EXP) [ยังไม่ได้กำหนด] ไอคอนสกิลยังใช้ไอคอน Passive ของสายนั้นแทน

| ไอคอน | สกิล | อาวุธ | การเล็ง | พื้นที่ | ระยะร่าย | SP |
| --- | --- | --- | --- | --- | --- | --- |
| ![](assets/skills/cleaving_strike.png){scale=1} | Cleaving Strike | Greatsword | เป้าหมายเดียว | 1 × 1 ช่อง | - | 8 |
| ![](assets/skills/crescent_slash.png){scale=1} | Crescent Slash | Greatsword | พื้นที่ด้านหน้า | 3 × 1 ช่อง (ขยายเป็น 3 × 2 ช่อง) | 1.5 ช่อง | 12 |
| ![](assets/skills/earthshatter.png){scale=1} | Earthshatter | Greatsword | เลือกจุดบนพื้น | 3 × 3 ช่อง (ขยายเป็น 5 × 5 ช่อง) | 3 ช่อง | 18 |
| ![](assets/skills/shield_bash.png){scale=1} | Shield Bash | Sword & Shield | เป้าหมายเดียว | 1 × 1 ช่อง | - | 7 |
| ![](assets/skills/sword_tempest.png){scale=1} | Sword Tempest | Sword & Shield | พื้นที่ด้านหน้า | 3 × 1 ช่อง (ขยายเป็น 3 × 2 ช่อง) | 1.5 ช่อง | 10 |
| ![](assets/skills/shield_shockwave.png){scale=1} | Shield Shockwave | Sword & Shield | รอบตัว | 3 × 3 ช่อง (ขยายเป็น 5 × 5 ช่อง) | - | 14 |
| ![](assets/skills/war_cry.png){scale=1} | War Cry | ทุกแบบ | บัฟตัวเอง | - | - | 15 |
| ![](assets/skills/iron_will.png){scale=1} | Iron Will | ทุกแบบ | บัฟตัวเอง | - | - | 15 |

### Skill Scaling (ระดับ 1–5)

| สกิล | ค่า | Lv.1 | Lv.2 | Lv.3 | Lv.4 | Lv.5 |
| --- | --- | --- | --- | --- | --- | --- |
| Cleaving Strike | ความเสียหาย (% Melee ATK) | 210% | 280% | 350% | 425% | 500% |
|  | Cooldown (วินาที) | 3 | 2.75 | 2.5 | 2.25 | 2 |
| Crescent Slash | ความเสียหาย (% Melee ATK) | 150% | 200% | 250% | 300% | 350% |
|  | Cooldown (วินาที) | 3.5 | 3.25 | 3 | 2.75 | 2.5 |
| Earthshatter | ความเสียหาย (% Melee ATK) | 200% | 260% | 320% | 385% | 450% |
|  | Cooldown (วินาที) | 5 | 4.6 | 4.2 | 3.8 | 3.5 |
| Shield Bash | ความเสียหาย (% Melee ATK) | 190% | 235% | 280% | 330% | 380% |
|  | Cooldown (วินาที) | 3 | 2.75 | 2.5 | 2.25 | 2 |
| Sword Tempest | ความเสียหาย (% Melee ATK) | 130% | 165% | 200% | 235% | 270% |
|  | Cooldown (วินาที) | 3 | 2.75 | 2.5 | 2.25 | 2 |
| Shield Shockwave | ความเสียหาย (% Melee ATK) | 150% | 190% | 230% | 270% | 310% |
|  | Cooldown (วินาที) | 4.5 | 4.1 | 3.7 | 3.3 | 3 |
| War Cry | Melee ATK +% | 5% | 10% | 15% | 20% | 25% |
| Iron Will | DEF และ MDEF +% | 10% | 15% | 20% | 25% | 30% |

War Cry และ Iron Will: SP 15, Cooldown 30 วินาที, อยู่ได้ 120 วินาที (Passive เพิ่มได้) ร่ายด้วยท่า Cast ของอาวุธที่ถือ [Implemented]

### กติกาของสกิล

- โบนัสความเสียหายของสกิลเดียวกันจาก Passive **บวกกันก่อน** แล้วคูณกับค่าฐานครั้งเดียว [Implemented]
- โบนัส "Crowd" ทำงานเมื่อโดนเป้าหมายอย่างน้อย 2 ตัว (Crescent Slash, Sword Tempest) หรือ 3 ตัว (Earthshatter, Shield Shockwave) [Implemented]
- ระยะของสกิลพื้นที่ด้านหน้า = 0.5 + ความลึกของพื้นที่ (1.5 ช่อง หรือ 2.5 ช่องเมื่อขยาย) [Implemented]
- SP ที่ลดด้วย Passive ไม่ปัดเศษ (เช่น 18 SP − 25% = 13.5) [ยังไม่ได้กำหนด]
- การได้ Skill Level 2–5 (Skill EXP) [ยังไม่ได้กำหนด]

## VFX ของ Vanguard

![Cleaving Strike](assets/vfx/cleaving_strike.png){scale=2} ![Crescent Slash](assets/vfx/crescent_slash.png){scale=2} ![Earthshatter](assets/vfx/earthshatter.png){scale=2} ![Shield Bash](assets/vfx/shield_bash.png){scale=2}

![Sword Tempest 3×1](assets/vfx/sword_tempest.png){scale=2} ![Sword Tempest 3×2](assets/vfx/sword_tempest_3x2.png){scale=2} ![War Cry Aura](assets/vfx/war_cry_aura.png){scale=2} ![Iron Will Aura](assets/vfx/iron_will_aura.png){scale=2}

![Shield Shockwave 3×3](assets/vfx/shield_shockwave.png){scale=1} ![Shield Shockwave 5×5](assets/vfx/shield_shockwave_5x5.png){scale=1}

> ยังไม่มี: VFX ของ Counter, ชีต Crescent Slash 3×2 และ Earthshatter 5×5 แยก (ใช้ภาพเดิมขยาย) [ยังไม่ได้กำหนด]

![หน้าต่างสกิล (K)](assets/screens/ui_skill_window.png){width=75%}

# Passive Trees {#passives}

## กติกาทั่วไป

- ใช้แต้ม Passive ปลดล็อก/อัปเกรดโหนด แต่ละโหนดมีระดับสูงสุดของตัวเอง [Implemented]
- ต้องปลดโหนดกลาง (Root) ก่อน แล้วจึงต่อไปยังสายอื่น [Implemented]
- รีเซ็ตได้ (คืนแต้มโหนดเสริม) [Implemented]
- Passive ของสายอาวุธมีผลเฉพาะเมื่อถืออาวุธนั้น [Implemented]

## Drifter Tree

10 โหนด แต้มสูงสุด 10 แต้ม (Lv.1–10) โหนดกลาง: ปณิธานผู้พเนจร แตก 3 สาย ซ้าย (โจมตี) ขวา (ป้องกัน) ล่าง (ความเร็ว)

| ไอคอน | โหนด | สาย | ระดับสูงสุด | ผลต่อระดับ | ต้องมีก่อน |
| --- | --- | --- | --- | --- | --- |
| ![](assets/passives/drifter/drifters_resolve.png){scale=1} | ปณิธานผู้พเนจร | กลาง | 1 | Melee ATK +3, Max HP +5 | - |
| ![](assets/passives/drifter/combat_training.png){scale=1} | ฝึกการต่อสู้ | ซ้าย | 2 | Melee ATK +3 | ปณิธานผู้พเนจร |
| ![](assets/passives/drifter/precision.png){scale=1} | ความแม่นยำ | ซ้าย | 2 | HIT +5 | ฝึกการต่อสู้ |
| ![](assets/passives/drifter/power_strike.png){scale=1} | ฟาดทรงพลัง | ซ้าย | 2 | ความเสียหาย Power Thrust +5% | ความแม่นยำ |
| ![](assets/passives/drifter/basic_guard.png){scale=1} | การป้องกันพื้นฐาน | ขวา | 2 | DEF +3, MDEF +3 | ปณิธานผู้พเนจร |
| ![](assets/passives/drifter/vitality.png){scale=1} | พลังชีวิต | ขวา | 2 | Max HP +5% | การป้องกันพื้นฐาน |
| ![](assets/passives/drifter/recovery.png){scale=1} | ฟื้นฟู | ขวา | 2 | Heal ฟื้น HP เพิ่ม 10% | พลังชีวิต |
| ![](assets/passives/drifter/swiftness.png){scale=1} | ว่องไว | ล่าง | 2 | ASPD +2% | ปณิธานผู้พเนจร |
| ![](assets/passives/drifter/evasion.png){scale=1} | หลบหลีก | ล่าง | 2 | FLEE +4 | ว่องไว |
| ![](assets/passives/drifter/opportunity.png){scale=1} | จังหวะโอกาส | ล่าง | 2 | Critical Rate +1% | หลบหลีก |

![หน้าต่าง Passive Tree ของ Drifter (P)](assets/screens/ui_passive_tree_drifter.png){width=75%}

## Vanguard Tree

64 โหนด ใช้แต้มได้ 10–50 แต้ม (Lv.10–50) แต่ละโหนดมีเลเวลตัวละครขั้นต่ำ ค่าทั้งหมดมาจากเอกสารออกแบบ V3 ซึ่งยังไม่ล็อกสมดุล [Proposed]

### แกนหลัก

| ไอคอน | โหนด | Lv. | ระดับสูงสุด | ผลต่อระดับ | ต่อจาก |
| --- | --- | --- | --- | --- | --- |
| ![](assets/passives/vanguard/vanguard.png){scale=1} | Vanguard | 10 | 1 | Max HP +1% | - |
| ![](assets/passives/vanguard/greatsword_mastery.png){scale=1} | Greatsword Mastery (Greatsword) | 10 | 5 | Melee ATK +1% | Vanguard |
| ![](assets/passives/vanguard/sword_shield_mastery.png){scale=1} | Sword & Shield Mastery (Sword & Shield) | 10 | 5 | Melee ATK +1% | Vanguard |

### Martial Mastery (โจมตีปกติ)

| ไอคอน | โหนด | Lv. | ระดับสูงสุด | ผลต่อระดับ | ต่อจาก |
| --- | --- | --- | --- | --- | --- |
| ![](assets/passives/vanguard/weapon_training.png){scale=1} | Weapon Training | 10 | 5 | ความเสียหายโจมตีปกติ +1% | Vanguard |
| ![](assets/passives/vanguard/martial_proficiency.png){scale=1} | Martial Proficiency | 15 | 5 | ความเสียหายโจมตีปกติ +2% | Weapon Training |
| ![](assets/passives/vanguard/battle_rhythm.png){scale=1} | Battle Rhythm | 20 | 5 | ASPD +1 | Martial Proficiency |
| ![](assets/passives/vanguard/martial_precision.png){scale=1} | Precision | 25 | 5 | Critical Rate โจมตีปกติ +1% | Martial Proficiency |
| ![](assets/passives/vanguard/relentless_assault.png){scale=1} | Relentless Assault | 35 | 5 | ความเสียหายโจมตีปกติ +3% | Battle Rhythm |
| ![](assets/passives/vanguard/martial_expert.png){scale=1} | Martial Expert | 45 | 4 | ความเสียหายโจมตีปกติ +3% | Precision |
| ![](assets/passives/vanguard/weapon_grandmaster.png){scale=1} | Weapon Grandmaster | 50 | 1 | ความเสียหายโจมตีปกติ +8% | Martial Proficiency |

### War Cry

| ไอคอน | โหนด | Lv. | ระดับสูงสุด | ผลต่อระดับ | ต่อจาก |
| --- | --- | --- | --- | --- | --- |
| ![](assets/passives/vanguard/lasting_fury.png){scale=1} | Lasting Fury | 15 | 5 | ระยะเวลา War Cry +12 วินาที | Vanguard |
| ![](assets/passives/vanguard/enhanced_fury.png){scale=1} | Enhanced Fury | 30 | 5 | ผลของ War Cry +10% | Lasting Fury |

### Iron Will

| ไอคอน | โหนด | Lv. | ระดับสูงสุด | ผลต่อระดับ | ต่อจาก |
| --- | --- | --- | --- | --- | --- |
| ![](assets/passives/vanguard/lasting_defense.png){scale=1} | Lasting Defense | 15 | 5 | ระยะเวลา Iron Will +12 วินาที | Vanguard |
| ![](assets/passives/vanguard/enhanced_defense.png){scale=1} | Enhanced Defense | 30 | 5 | ผลของ Iron Will +10% | Lasting Defense |

### Cleaving Strike (Greatsword)

| ไอคอน | โหนด | Lv. | ระดับสูงสุด | ผลต่อระดับ | ต่อจาก |
| --- | --- | --- | --- | --- | --- |
| ![](assets/passives/vanguard/focused_cleave.png){scale=1} | Focused Cleave (Greatsword) | 10 | 5 | ความเสียหาย Cleaving Strike +1% | Greatsword Mastery |
| ![](assets/passives/vanguard/heavy_cleave.png){scale=1} | Heavy Cleave (Greatsword) | 15 | 5 | ความเสียหาย Cleaving Strike +2% | Focused Cleave |
| ![](assets/passives/vanguard/efficient_strike.png){scale=1} | Efficient Strike (Greatsword) | 20 | 5 | SP ของ Cleaving Strike -5% | Heavy Cleave |
| ![](assets/passives/vanguard/armor_breaker.png){scale=1} | Armor Breaker (Greatsword) | 25 | 5 | Cleaving Strike เจาะ DEF 2% | Efficient Strike |
| ![](assets/passives/vanguard/execution_mastery.png){scale=1} | Execution Mastery (Greatsword) | 35 | 5 | ความเสียหาย Cleaving Strike +3% | Armor Breaker |
| ![](assets/passives/vanguard/brutal_strike.png){scale=1} | Brutal Strike (Greatsword) | 45 | 4 | ความเสียหาย Cleaving Strike +5% | Execution Mastery |
| ![](assets/passives/vanguard/executioner.png){scale=1} | Executioner (Greatsword) | 50 | 1 | ความเสียหาย Cleaving Strike +10% | Brutal Strike |

### Crescent Slash (Greatsword)

| ไอคอน | โหนด | Lv. | ระดับสูงสุด | ผลต่อระดับ | ต่อจาก |
| --- | --- | --- | --- | --- | --- |
| ![](assets/passives/vanguard/crescent_mastery.png){scale=1} | Crescent Mastery (Greatsword) | 10 | 5 | ความเสียหาย Crescent Slash +1% | Greatsword Mastery |
| ![](assets/passives/vanguard/heavy_sweep.png){scale=1} | Heavy Sweep (Greatsword) | 15 | 5 | ความเสียหาย Crescent Slash +2% | Crescent Mastery |
| ![](assets/passives/vanguard/efficient_sweep.png){scale=1} | Efficient Sweep (Greatsword) | 20 | 5 | SP ของ Crescent Slash -5% | Heavy Sweep |
| ![](assets/passives/vanguard/crowd_slayer.png){scale=1} | Crowd Slayer (Greatsword) | 25 | 5 | Crescent Slash +2% เมื่อโดน ≥ 2 ตัว | Efficient Sweep |
| ![](assets/passives/vanguard/crescent_expert.png){scale=1} | Crescent Expert (Greatsword) | 35 | 5 | ความเสียหาย Crescent Slash +3% | Crowd Slayer |
| ![](assets/passives/vanguard/sweeping_force.png){scale=1} | Sweeping Force (Greatsword) | 45 | 4 | ความเสียหาย Crescent Slash +5% | Crescent Expert |
| ![](assets/passives/vanguard/grand_crescent.png){scale=1} | Grand Crescent (Greatsword) | 50 | 1 | ขยายพื้นที่ Crescent Slash เป็น 3 × 2 ช่อง | Sweeping Force |

### Earthshatter (Greatsword)

| ไอคอน | โหนด | Lv. | ระดับสูงสุด | ผลต่อระดับ | ต่อจาก |
| --- | --- | --- | --- | --- | --- |
| ![](assets/passives/vanguard/crushing_impact.png){scale=1} | Crushing Impact (Greatsword) | 10 | 5 | ความเสียหาย Earthshatter +1% | Greatsword Mastery |
| ![](assets/passives/vanguard/heavy_impact.png){scale=1} | Heavy Impact (Greatsword) | 15 | 5 | ความเสียหาย Earthshatter +2% | Crushing Impact |
| ![](assets/passives/vanguard/efficient_leap.png){scale=1} | Efficient Leap (Greatsword) | 20 | 5 | SP ของ Earthshatter -5% | Heavy Impact |
| ![](assets/passives/vanguard/seismic_force.png){scale=1} | Seismic Force (Greatsword) | 25 | 5 | Earthshatter +2% เมื่อโดน ≥ 3 ตัว | Efficient Leap |
| ![](assets/passives/vanguard/ground_breaker.png){scale=1} | Ground Breaker (Greatsword) | 35 | 5 | ความเสียหาย Earthshatter +3% | Seismic Force |
| ![](assets/passives/vanguard/earthshatter_mastery.png){scale=1} | Earthshatter Mastery (Greatsword) | 45 | 3 | ความเสียหาย Earthshatter +5% | Ground Breaker |
| ![](assets/passives/vanguard/titans_leap.png){scale=1} | Titan's Leap (Greatsword) | 50 | 1 | ระยะกระโดด Earthshatter +1 ช่อง | Earthshatter Mastery |
| ![](assets/passives/vanguard/cataclysm.png){scale=1} | Cataclysm (Greatsword) | 50 | 1 | ขยายพื้นที่ Earthshatter เป็น 5 × 5 ช่อง | Earthshatter Mastery |

### Shield Bash (Sword & Shield)

| ไอคอน | โหนด | Lv. | ระดับสูงสุด | ผลต่อระดับ | ต่อจาก |
| --- | --- | --- | --- | --- | --- |
| ![](assets/passives/vanguard/shield_impact.png){scale=1} | Shield Impact (Sword & Shield) | 10 | 5 | ความเสียหาย Shield Bash +1% | Sword & Shield Mastery |
| ![](assets/passives/vanguard/heavy_bash.png){scale=1} | Heavy Bash (Sword & Shield) | 15 | 5 | ความเสียหาย Shield Bash +2% | Shield Impact |
| ![](assets/passives/vanguard/efficient_bash.png){scale=1} | Efficient Bash (Sword & Shield) | 20 | 5 | SP ของ Shield Bash -5% | Heavy Bash |
| ![](assets/passives/vanguard/armor_crush.png){scale=1} | Armor Crush (Sword & Shield) | 25 | 5 | Shield Bash เจาะ DEF 2% | Efficient Bash |
| ![](assets/passives/vanguard/crushing_shield.png){scale=1} | Crushing Shield (Sword & Shield) | 35 | 5 | ความเสียหาย Shield Bash +3% | Armor Crush |
| ![](assets/passives/vanguard/shield_expert.png){scale=1} | Shield Expert (Sword & Shield) | 45 | 4 | ความเสียหาย Shield Bash +5% | Crushing Shield |
| ![](assets/passives/vanguard/juggernaut.png){scale=1} | Juggernaut (Sword & Shield) | 50 | 1 | ความเสียหาย Shield Bash +10% | Shield Expert |

### Sword Tempest (Sword & Shield)

| ไอคอน | โหนด | Lv. | ระดับสูงสุด | ผลต่อระดับ | ต่อจาก |
| --- | --- | --- | --- | --- | --- |
| ![](assets/passives/vanguard/tempest_training.png){scale=1} | Tempest Training (Sword & Shield) | 10 | 5 | ความเสียหาย Sword Tempest +1% | Sword & Shield Mastery |
| ![](assets/passives/vanguard/sweeping_blade.png){scale=1} | Sweeping Blade (Sword & Shield) | 15 | 5 | ความเสียหาย Sword Tempest +2% | Tempest Training |
| ![](assets/passives/vanguard/efficient_tempest.png){scale=1} | Efficient Tempest (Sword & Shield) | 20 | 5 | SP ของ Sword Tempest -5% | Sweeping Blade |
| ![](assets/passives/vanguard/crowd_assault.png){scale=1} | Crowd Assault (Sword & Shield) | 25 | 5 | Sword Tempest +2% เมื่อโดน ≥ 2 ตัว | Efficient Tempest |
| ![](assets/passives/vanguard/tempest_mastery.png){scale=1} | Tempest Mastery (Sword & Shield) | 35 | 5 | ความเสียหาย Sword Tempest +3% | Crowd Assault |
| ![](assets/passives/vanguard/rapid_sweep.png){scale=1} | Rapid Sweep (Sword & Shield) | 45 | 4 | ความเสียหาย Sword Tempest +5% | Tempest Mastery |
| ![](assets/passives/vanguard/grand_tempest.png){scale=1} | Grand Tempest (Sword & Shield) | 50 | 1 | ขยายพื้นที่ Sword Tempest เป็น 3 × 2 ช่อง | Rapid Sweep |

### Shield Shockwave (Sword & Shield)

| ไอคอน | โหนด | Lv. | ระดับสูงสุด | ผลต่อระดับ | ต่อจาก |
| --- | --- | --- | --- | --- | --- |
| ![](assets/passives/vanguard/shockwave_training.png){scale=1} | Shockwave Training (Sword & Shield) | 10 | 5 | ความเสียหาย Shield Shockwave +1% | Sword & Shield Mastery |
| ![](assets/passives/vanguard/heavy_shockwave.png){scale=1} | Heavy Shockwave (Sword & Shield) | 15 | 5 | ความเสียหาย Shield Shockwave +2% | Shockwave Training |
| ![](assets/passives/vanguard/efficient_shockwave.png){scale=1} | Efficient Shockwave (Sword & Shield) | 20 | 5 | SP ของ Shield Shockwave -5% | Heavy Shockwave |
| ![](assets/passives/vanguard/surrounded.png){scale=1} | Surrounded (Sword & Shield) | 25 | 5 | Shield Shockwave +2% เมื่อโดน ≥ 3 ตัว | Efficient Shockwave |
| ![](assets/passives/vanguard/shockwave_mastery.png){scale=1} | Shockwave Mastery (Sword & Shield) | 35 | 5 | ความเสียหาย Shield Shockwave +3% | Surrounded |
| ![](assets/passives/vanguard/crushing_force.png){scale=1} | Crushing Force (Sword & Shield) | 45 | 4 | ความเสียหาย Shield Shockwave +5% | Shockwave Mastery |
| ![](assets/passives/vanguard/grand_shockwave.png){scale=1} | Grand Shockwave (Sword & Shield) | 50 | 1 | ขยายพื้นที่ Shield Shockwave เป็น 5 × 5 ช่อง | Crushing Force |

### Retaliation (Sword & Shield)

| ไอคอน | โหนด | Lv. | ระดับสูงสุด | ผลต่อระดับ | ต่อจาก |
| --- | --- | --- | --- | --- | --- |
| ![](assets/passives/vanguard/retaliation.png){scale=1} | Retaliation (Sword & Shield) | 10 | 5 | โอกาสสวนกลับ +1% | Sword & Shield Mastery |
| ![](assets/passives/vanguard/fortified_shield.png){scale=1} | Fortified Shield (Sword & Shield) | 15 | 5 | DEF +1%, MDEF +1% | Retaliation |
| ![](assets/passives/vanguard/punishing_counter.png){scale=1} | Punishing Counter (Sword & Shield) | 20 | 5 | ความเสียหายสวนกลับ +5% | Fortified Shield |
| ![](assets/passives/vanguard/counter_instinct.png){scale=1} | Counter Instinct (Sword & Shield) | 25 | 5 | โอกาสสวนกลับ +2% | Punishing Counter |
| ![](assets/passives/vanguard/iron_fortress.png){scale=1} | Iron Fortress (Sword & Shield) | 35 | 5 | ลดความเสียหายที่ได้รับ 1% | Counter Instinct |
| ![](assets/passives/vanguard/vengeance.png){scale=1} | Vengeance (Sword & Shield) | 45 | 4 | ความเสียหายสวนกลับ +10% | Iron Fortress |
| ![](assets/passives/vanguard/unbreakable_guardian.png){scale=1} | Unbreakable Guardian (Sword & Shield) | 50 | 1 | โอกาสสวนกลับ +5%, Cooldown สวนกลับ -0.5 วินาที | Vengeance |

> ยังไม่ได้ตัดสินใจ: เงื่อนไขก่อนหน้าของแต่ละโหนด (ต้อง Mastery 5/5 หรือไม่ ต้องเรียงตามลำดับในสายหรือไม่), เพดานลดความเสียหาย 25% / เพดาน DEF 85% (ข้อเสนอใน V3 ยังไม่ใส่ในเกม), Executioner / Juggernaut อาจเปลี่ยนเป็นกลไกคอมโบ [ยังไม่ได้กำหนด]

# กลไกการต่อสู้และ Auto Play {#combat}

## สูตรการต่อสู้

| กติกา | ค่า | สถานะ |
| --- | --- | --- |
| โอกาสโจมตีโดน | 75 + HIT − FLEE (จำกัด 5–95%) | [Implemented] |
| ความเสียหาย | ATK − DEF (ขั้นต่ำ 1) | [Implemented] |
| คริติคอล | ไม่พลาดเสมอ × Critical Damage % | [Implemented] |
| ฟื้น HP อัตโนมัติ | 1.5% ของ Max HP ต่อวินาที หลังไม่โดนโจมตี 4 วินาที | [Implemented] |
| ระยะโจมตีของผู้เล่น | 1.25 ช่อง | [Implemented] |
| ระยะล็อกเป้า (Keyboard Only / มือถือ) | 8 ช่อง | [Implemented] |
| มอนสเตอร์โจมตี | ความเสียหายกายภาพเท่านั้น | [Implemented] |
| การตายของผู้เล่น | ฟื้นที่จุดเริ่มของแผนที่นั้น, Auto Play ปิดเอง | [Implemented] |
| บทลงโทษเมื่อตาย (EXP / ไอเท็ม) | - | [ยังไม่ได้กำหนด] |

## Retaliation (สวนกลับ)

| ค่า | ค่าเริ่มต้น | สถานะ |
| --- | --- | --- |
| อาวุธ | Sword & Shield | [Implemented] |
| โอกาส | 0% (เพิ่มจาก Passive) | [Implemented] |
| ความเสียหาย | 100% ATK ใช้การทอยโดน/คริปกติ | [Implemented] |
| Cooldown ภายใน | 1.5 วินาที | [Implemented] |
| ระยะ | 1 ช่อง | [Implemented] |

## บัฟ

- War Cry / Iron Will คงอยู่หลังตายและเปลี่ยนแผนที่ แต่ไม่ถูกบันทึกในเซฟ [ยังไม่ได้กำหนด]
- โบนัส % (Mastery, Fortified Shield, War Cry, Iron Will) บวกกันแล้วคูณครั้งเดียว [Implemented]

## Auto Play

| การตั้งค่า | ช่วงค่า | ค่าเริ่มต้น | สถานะ |
| --- | --- | --- | --- |
| ระยะล่า (รัศมี) | 4–18 ช่อง (ทีละ 1) หรือทั้งแผนที่ | 10 ช่อง | [Implemented] |
| ใช้ยา HP เมื่อ HP ≤ | 5–95% (ทีละ 5) | 30% | [Implemented] |
| ใช้ยา SP เมื่อ SP ≤ | 5–95% | 30% (ปิดอยู่) | [Implemented] |
| ใช้สกิล Heal เมื่อ HP ≤ | 5–95% | 50% | [Implemented] |
| เลือกชนิดมอนสเตอร์ / ลำดับสกิล | เลือกเอง / ลากเรียง | ทั้งหมด | [Implemented] |

ลำดับเป้าหมาย: ผู้ที่โจมตีเรา → มอนสเตอร์ที่กำลังสู้กับเราอยู่ → เป้าปัจจุบัน → ตัวที่ใกล้ที่สุดในวงล่า, ตัดสินใจทุก 150 ms, ใช้เฉพาะสกิลโจมตีบน Hotbar ตามลำดับ, บัฟร่ายก่อนเมื่อหมดเวลา, คลิกเอง/กด WASD จะหยุดชั่วคราว 1.5 วินาที, กด **X** เปิด/ปิด [Implemented]

ไม่มีโดยการออกแบบ: ส่งภารกิจอัตโนมัติ ตามปาร์ตี้ ถอยหนี นั่งพัก น้ำหนัก [Implemented]

# อุปกรณ์ ไอเท็ม และไอคอนไอเท็ม {#items}

## ช่องอุปกรณ์และกระเป๋า

| หัวข้อ | ค่า | สถานะ |
| --- | --- | --- |
| ช่องอุปกรณ์ | Weapon, Hat, Armor, Shoes, Charm | [Implemented] |
| ไอเท็มที่มีจริง | Weapon และ Armor เท่านั้น (Hat / Shoes / Charm ยังไม่มีไอเท็ม) | [Planned] |
| ช่องกระเป๋า | 100 ช่อง | [Implemented] |
| อุปกรณ์เริ่มต้น (Drifter) | ชุดผ้าเก่า | [Implemented] |
| ร้านค้า / ราคา / การขาย | - | [ยังไม่ได้กำหนด] |
| น้ำหนัก | ไม่มีโดยการออกแบบ | [Implemented] |

![หน้าต่างกระเป๋า (I)](assets/screens/ui_inventory_window.png){width=75%}

## อุปกรณ์

| ไอคอน | ไอเท็ม | ช่อง / อาวุธ | Lv. | ผล | ซ้อนได้ | สถานะ |
| --- | --- | --- | --- | --- | --- | --- |
| ![](assets/items/weapon_rusty_dagger.png){scale=1} | มีดสนิม | Weapon / Dagger | 1 | ATK +4 | ไม่ได้ | [Implemented] |
| ![](assets/items/vanguard_wood_sword_shield.png){scale=1} | ดาบและโล่ไม้ | Weapon / Sword & Shield | 10 | ATK +5, DEF +5 | ไม่ได้ | [Implemented] |
| ![](assets/items/vanguard_iron_greatsword.png){scale=1} | ดาบใหญ่เหล็ก | Weapon / Greatsword | 10 | ATK +10 | ไม่ได้ | [Implemented] |
| ![](assets/items/vanguard_armor.png){scale=1} | เกราะ Vanguard | Armor | 10 | DEF +8 | ไม่ได้ | [Implemented] |
| ![](assets/items/armor_worn_cloth.png){scale=1} | ชุดผ้าเก่า | Armor | 1 | DEF +1 | ไม่ได้ | [Implemented] |

## ไอเท็มใช้แล้วหมด

| ไอคอน | ไอเท็ม | ช่อง / อาวุธ | Lv. | ผล | ซ้อนได้ | สถานะ |
| --- | --- | --- | --- | --- | --- | --- |
| ![](assets/items/consumable_red_healing_potion.png){scale=1} | ยาแดงฟื้นฟู | ใช้แล้วหมด | 1 | ฟื้น HP 50 | ได้ | [Implemented] |
| ![](assets/items/consumable_sp_recovery_potion.png){scale=1} | ยาฟ้าฟื้นฟู | ใช้แล้วหมด | 1 | ฟื้น SP 30% ของ Max SP | ได้ | [Implemented] |

## คัมภีร์สกิล

| ไอคอน | ไอเท็ม | ช่อง / อาวุธ | Lv. | ผล | ซ้อนได้ | สถานะ |
| --- | --- | --- | --- | --- | --- | --- |
| ![](assets/items/scroll_power_thrust.png){scale=1} | คัมภีร์ทิ่มสุดแรง | คัมภีร์สกิล | 1 | เรียนสกิล Power Thrust (ทิ่มสุดแรง) | ไม่ได้ | [Implemented] |
| ![](assets/items/scroll_heal.png){scale=1} | คัมภีร์ฟื้นฟู | คัมภีร์สกิล | 1 | เรียนสกิล Heal (ฟื้นฟู) | ไม่ได้ | [Implemented] |

# สารานุกรมมอนสเตอร์ {#monsters}

ทุกตัวเดินสุ่มในรัศมี 3 ช่อง เกิดใหม่หลังตาย 5 วินาที ได้ EXP และ Gold ครั้งเดียวต่อการตาย ยังไม่มีระบบดรอปไอเท็ม [ยังไม่ได้กำหนด]

| ภาพ | มอนสเตอร์ | Lv. | HP | ATK | DEF | EXP | Gold | พื้นที่เกิด |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ![](assets/monsters/voidmite_idle.png){scale=1} | Void Mite | 1 | 24 | 15 | 1 | 20 | 1 | Ashen Zone 1 (20 ตัว) |
| ![](assets/monsters/mutant_wolf_idle.png){scale=1} | Mutant Wolf | 3 | 45 | 23 | 2 | 32 | 3 | Ashen Zone 2 (20 ตัว) |
| ![](assets/monsters/dark_avian_idle.png){scale=1} | Dark Avian | 5 | 77 | 39 | 3 | 54 | 5 | Ashen Zone 3 (20 ตัว) |
| ![](assets/monsters/mutant_boar_idle.png){scale=1} | Mutant Boar | 7 | 100 | 42 | 2 | 60 | 7 | Ashen Zone 4 (20 ตัว) |

## Void Mite

![ท่ายืน](assets/monsters/voidmite_idle.png){scale=3} ![จังหวะโจมตีโดน](assets/monsters/voidmite_attack.png){scale=3} ![VFX การโจมตี](assets/monsters/voidmite_vfx.png){scale=3}

| หัวข้อ | ค่า | หัวข้อ | ค่า |
| --- | --- | --- | --- |
| **เลเวล** | 1 | **Max HP** | 24 |
| **ATK** | 15 | **DEF** | 1 |
| **HIT** | 120 | **FLEE** | 70 |
| **ระยะห่างการโจมตี** | 2,600 ms | **ระยะโจมตี** | 0.9 ช่อง |
| **ความเร็วเดิน / ไล่** | 0.9 / 1.2 | **ไล่ตามได้ไกล** | 7 ช่อง |
| **EXP** | 20 | **Gold** | 1 |
| **จุดเกิด** | Ashen Crossroads Zone 1, 20 ตัว (แถว 91–118) | **ดรอป** | [ยังไม่ได้กำหนด] |
| **การเคลื่อนที่** | เดินบนพื้น | **เกิดใหม่** | 5 วินาที |

## Mutant Wolf

![ท่ายืน](assets/monsters/mutant_wolf_idle.png){scale=3} ![จังหวะโจมตีโดน](assets/monsters/mutant_wolf_attack.png){scale=3} ![VFX การโจมตี](assets/monsters/mutant_wolf_vfx.png){scale=3}

| หัวข้อ | ค่า | หัวข้อ | ค่า |
| --- | --- | --- | --- |
| **เลเวล** | 3 | **Max HP** | 45 |
| **ATK** | 23 | **DEF** | 2 |
| **HIT** | 200 | **FLEE** | 85 |
| **ระยะห่างการโจมตี** | 1,900 ms | **ระยะโจมตี** | 1.1 ช่อง |
| **ความเร็วเดิน / ไล่** | 1.3 / 2.4 | **ไล่ตามได้ไกล** | 9 ช่อง |
| **EXP** | 32 | **Gold** | 3 |
| **จุดเกิด** | Ashen Crossroads Zone 2, 20 ตัว (แถว 63–86) | **ดรอป** | [ยังไม่ได้กำหนด] |
| **การเคลื่อนที่** | เดินบนพื้น | **เกิดใหม่** | 5 วินาที |

## Dark Avian

![ท่ายืน](assets/monsters/dark_avian_idle.png){scale=3} ![จังหวะโจมตีโดน](assets/monsters/dark_avian_attack.png){scale=3} ![VFX การโจมตี](assets/monsters/dark_avian_vfx.png){scale=3}

| หัวข้อ | ค่า | หัวข้อ | ค่า |
| --- | --- | --- | --- |
| **เลเวล** | 5 | **Max HP** | 77 |
| **ATK** | 39 | **DEF** | 3 |
| **HIT** | 200 | **FLEE** | 95 |
| **ระยะห่างการโจมตี** | 2,200 ms | **ระยะโจมตี** | 1.2 ช่อง |
| **ความเร็วเดิน / ไล่** | 1.4 / 2.6 | **ไล่ตามได้ไกล** | 10 ช่อง |
| **EXP** | 54 [Proposed] | **Gold** | 5 |
| **จุดเกิด** | Ashen Crossroads Zone 3, 20 ตัว (แถว 43–60) | **ดรอป** | [ยังไม่ได้กำหนด] |
| **การเคลื่อนที่** | บิน สูง 32 px (ลอยขึ้นลง 2 px ทุก 1.6 วินาที) | **เกิดใหม่** | 5 วินาที |

## Mutant Boar

![ท่ายืน](assets/monsters/mutant_boar_idle.png){scale=3} ![จังหวะโจมตีโดน](assets/monsters/mutant_boar_attack.png){scale=3} ![VFX การโจมตี](assets/monsters/mutant_boar_vfx.png){scale=3}

| หัวข้อ | ค่า | หัวข้อ | ค่า |
| --- | --- | --- | --- |
| **เลเวล** | 7 | **Max HP** | 100 |
| **ATK** | 42 | **DEF** | 2 |
| **HIT** | 150 | **FLEE** | 85 |
| **ระยะห่างการโจมตี** | 1,900 ms | **ระยะโจมตี** | 1.1 ช่อง |
| **ความเร็วเดิน / ไล่** | 1.3 / 2.4 | **ไล่ตามได้ไกล** | 9 ช่อง |
| **EXP** | 60 | **Gold** | 7 |
| **จุดเกิด** | Ashen Crossroads Zone 4, 20 ตัว (แถว 21–40) | **ดรอป** | [ยังไม่ได้กำหนด] |
| **การเคลื่อนที่** | เดินบนพื้น | **เกิดใหม่** | 5 วินาที |

> ค่า EXP ทั้งหมดเป็นค่าเริ่มต้นสำหรับแผนที่แรก (ยังไม่ใช่ค่าสุดท้าย) ค่า EXP ของ Dark Avian เป็นค่าเสนอ (32 × 1.7) [Proposed]

# สารานุกรม NPC {#npcs}

| ภาพ | ชื่อ | แผนที่ | ตำแหน่ง (col, row) | บทบาท | บริการ | สถานะ |
| --- | --- | --- | --- | --- | --- | --- |
| ![](assets/npcs/city_guard_01.png){scale=1} | Mateus | Ashen Crossroads | 14, 105 | ทหารยามเมือง | บทสนทนาและภารกิจช่วงเริ่มเกม (Tutorial) | [Implemented] |
| ![](assets/npcs/city_guard_jack.png){scale=1} | Jack | Ashen Crossroads | 13, 3 | ทหารยามหน้าประตูเมือง | บทสนทนา (ไม่มีรางวัล) | [Implemented] |
| ![](assets/npcs/city_guard_sonny.png){scale=1} | Sonny | Ashen Crossroads | 16, 3 | ทหารยามหน้าประตูเมือง | บทสนทนา, เปิดประตูมิติไป Dawnkeep | [Implemented] |
| ![](assets/npcs/roland_01.png){scale=1} | Roland | Ashen Crossroads | 8, 77 | ผู้ฝึกสอนในบ้านร้าง | บทสนทนาและภารกิจช่วงเริ่มเกม (Tutorial) | [Implemented] |
| ![](assets/npcs/vanguard_instructor.png){scale=1} | Vanguard Instructor | Dawnkeep | 47, 51 | ครูฝึก Vanguard | เปลี่ยนคลาส Drifter → Vanguard | [Implemented] |

![Mateus](assets/npcs/city_guard_01.png){scale=3} ![Jack](assets/npcs/city_guard_jack.png){scale=3} ![Sonny](assets/npcs/city_guard_sonny.png){scale=3} ![Roland](assets/npcs/roland_01.png){scale=3} ![Vanguard Instructor](assets/npcs/vanguard_instructor.png){scale=3}

> ยังไม่มี NPC ร้านค้า คลังเก็บของ หรือจุดเซฟใน Dawnkeep [ยังไม่ได้กำหนด]

# แผนที่โลก {#maps}

| แผนที่ | ขนาด (ช่อง) | จุดเริ่ม | ประเภท | BGM | มอนสเตอร์ | สถานะ |
| --- | --- | --- | --- | --- | --- | --- |
| Ashen Crossroads | 30 × 120 | 14, 118 | โซนล่ามอนสเตอร์ | ashen_zone | 80 ตัว | [Implemented] |
| Dawnkeep | 96 × 96 | 47, 86 | เมือง | dawnkeep | ไม่มี | [Implemented] |

## ประตูมิติ (Golden Warp Portal)

| ประตู | อยู่ที่ | ไปที่ | การเปิด | สถานะ |
| --- | --- | --- | --- | --- |
| Dawnkeep Gate | Ashen Crossroads (14, 3) | Dawnkeep (47, 86) | เปิดหลังคุยกับ Sonny ที่ประตูเมือง | [Implemented] |
| Dawnkeep Exit | Dawnkeep (47, 91) | Ashen Crossroads (14, 5) | เปิดตลอด | [Implemented] |

![Golden Warp Portal (หันทิศ SE, 64 × 128)](assets/environment/golden_warp_portal.png){scale=2}

เดินเหยียบประตูเพื่อวาร์ปทันที (ไม่วาร์ประหว่าง Auto Play) หลังมาถึงประตูจะปิด 1 วินาทีเพื่อกันวาร์ปวน [Implemented]

## Ashen Crossroads

เมืองยุคกลางที่พังทลาย 30 × 120 ช่อง เรียงเป็นแนวยาวจากจุดเริ่ม (ล่าง) ถึงประตูเมือง Dawnkeep (บน) ความยากเพิ่มขึ้นตามโซน

![ภาพรวม Ashen Crossroads](assets/maps/ashen_crossroads_overview.png){width=100%}

| โซน | พื้นที่ (col, row, กว้าง × สูง) | มอนสเตอร์ / NPC |
| --- | --- | --- |
| Zone 1 – จุดเริ่ม | 0, 90, 30 × 30 | Void Mite, Mateus |
| Zone 2 – ถนนยุคกลางที่พัง | 0, 62, 30 × 28 | Mutant Wolf, Roland |
| Zone 3 – ลานซากปรักหักพังกลางเมือง | 0, 42, 30 × 20 | Dark Avian |
| ถนนผู้แสวงบุญ (ทางไป Zone 5) | 19, 21, 11 × 21 | Mutant Boar |
| Zone 4 – ย่านบ้านพัง | 0, 21, 19 × 21 | Mutant Boar |
| Zone 5 – ประตูเมืองและโบสถ์ร้าง | 0, 0, 30 × 21 | ไม่มี (Jack, Sonny, ประตูมิติ) |

![Zone 1 – จุดเริ่ม](assets/maps/ashen_zone1_start.png){width=100%}

![Zone 2 – ถนนยุคกลางที่พัง](assets/maps/ashen_zone2_street.png){width=100%}

![Zone 3 – ลานซากปรักหักพังกลางเมือง](assets/maps/ashen_zone3_plaza.png){width=100%}

![Zone 4 – ย่านบ้านพัง](assets/maps/ashen_zone4_housing.png){width=100%}

![Zone 5 – ประตูเมืองและโบสถ์ร้าง](assets/maps/ashen_zone5_chapel.png){width=100%}

## Dawnkeep

เมืองป้อมที่มีกำแพงล้อมรอบ 96 × 96 ช่อง หลังภัยพิบัติ อาคารส่วนใหญ่ยังพังอยู่ ประตูหลักอยู่ที่กำแพงล่างซ้าย

![ภาพรวม Dawnkeep](assets/maps/dawnkeep_overview.png){width=100%}

| พื้นที่ | col, row, กว้าง × สูง |
| --- | --- |
| ประตูหลัก (จุดมาถึง) | 36, 76, 23 × 20 |
| ลานกว้าง (น้ำพุ, Vanguard Instructor) | 36, 37, 24 × 23 |
| ปราสาท (Citadel) | 10, 10, 23 × 23 |
| โบสถ์และหอระฆัง | 62, 8, 27 × 20 |
| ย่านที่พักอาศัย (ตะวันตก) | 7, 33, 29 × 56 |
| ย่านที่พักอาศัย (ใต้) | 36, 60, 53 × 29 |
| ย่านที่พักอาศัย (ตะวันออก) | 62, 28, 27 × 32 |
| ย่านที่พักอาศัย (เหนือ) | 36, 7, 26 × 30 |

![ประตูหลักและประตูมิติขาออก](assets/maps/dawnkeep_gate.png){width=100%}

![ลานน้ำพุ](assets/maps/dawnkeep_plaza.png){width=100%}

![ปราสาท](assets/maps/dawnkeep_castle.png){width=100%}

![โบสถ์และหอระฆัง](assets/maps/dawnkeep_church.png){width=100%}

![ย่านที่พักอาศัย](assets/maps/dawnkeep_residential.png){width=100%}

## วัตถุในฉาก (ตัวอย่าง)

![บ้านหินพัง (Ashen)](assets/environment/ashen_house_stone.png){height=4cm} ![บ้านไม้พัง (Ashen)](assets/environment/ashen_house_timber.png){height=4cm} ![อนุสาวรีย์ (Ashen)](assets/environment/ashen_monument.png){height=4cm} ![หอระฆังพัง (Ashen)](assets/environment/ashen_bell_tower.png){height=4cm}

![ต้นไม้ตาย (Ashen)](assets/environment/ashen_dead_tree_a.png){height=3cm} ![เกวียน (Ashen)](assets/environment/ashen_cart_a.png){height=3cm} ![แผงตลาด (Dawnkeep)](assets/environment/dk2_stall_a.png){height=3cm} ![ต้นโอ๊ก (Dawnkeep)](assets/environment/dk2_oak_a.png){height=3cm} ![น้ำพุ (Dawnkeep)](assets/environment/dk2_fountain.png){height=3cm}

![หอปราสาท (Dawnkeep)](assets/environment/dk2_keep.png){height=4cm} ![โบสถ์ (Dawnkeep)](assets/environment/dk2_church.png){height=4cm} ![โรงเตี๊ยม (Dawnkeep)](assets/environment/dk2_inn.png){height=4cm} ![บ้านไม้ (Dawnkeep)](assets/environment/dk2_house_timber.png){height=4cm} ![ประตูเมือง (Dawnkeep)](assets/environment/dk2_gate.png){height=4cm}

> แผนที่ถัดไป ดันเจี้ยน และเมืองอื่น [Planned] ยังไม่มีรายละเอียด [ยังไม่ได้กำหนด]

# การควบคุมบน PC และมือถือ {#controls}

เมื่อเริ่มเกมครั้งแรกจะให้เลือกรูปแบบการควบคุม (เปลี่ยนภายหลังได้ในการตั้งค่า)

![หน้าจอเลือกรูปแบบการควบคุม](assets/screens/ui_control_mode_choice.png){width=75%}

## PC: เมาส์ + คีย์บอร์ด

| ปุ่ม / การกระทำ | ผล | สถานะ |
| --- | --- | --- |
| คลิกซ้าย | เดิน / โจมตีมอนสเตอร์ / คุยกับ NPC | [Implemented] |
| 1–8 | ใช้สกิลหรือไอเท็มบน Hotbar | [Implemented] |
| Q / E | ใช้ยาที่ตั้งไว้ (ช่องยา) | [Implemented] |
| T | หน้าต่าง Status | [Implemented] |
| I | กระเป๋า | [Implemented] |
| K | หน้าต่างสกิล | [Implemented] |
| P | Passive Tree | [Implemented] |
| X | เปิด/ปิด Auto Play | [Implemented] |
| Esc | ปิดหน้าต่าง / เมนู | [Implemented] |
| ล้อเมาส์ | ซูมกล้อง 75–125% | [Implemented] |

## PC: คีย์บอร์ดอย่างเดียว (Keyboard Only)

| ปุ่ม | ผล | สถานะ |
| --- | --- | --- |
| W A S D | เดิน | [Implemented] |
| Space | โจมตี / คุย (ล็อกมอนสเตอร์ที่ใกล้ที่สุดในระยะ 8 ช่อง) | [Implemented] |
| 1–8, Q, E และปุ่มหน้าต่าง | เหมือนโหมดเมาส์ | [Implemented] |

![HUD บน PC](assets/screens/ui_desktop_hud.png){width=75%}

## มือถือ (แนวนอน)

| ปุ่มบนจอ | ผล | สถานะ |
| --- | --- | --- |
| จอยสติ๊ก (ซ้ายล่าง) | เดิน | [Implemented] |
| ปุ่มโจมตี (ขวาล่าง) | โจมตีเป้าที่ล็อกไว้ / คุยกับ NPC | [Implemented] |
| วงล้อสกิล | ใช้สกิล กดค้างแล้วลากเพื่อเล็งสกิลพื้นที่ | [Implemented] |
| ปุ่ม HP / SP | ใช้ยา | [Implemented] |
| AUTO | เปิด/ปิด Auto Play | [Implemented] |
| แถบเมนู (ขวาบน) | Status, Passive, สกิล, กระเป๋า, เมนู, ตั้งค่า | [Implemented] |
| ถ่างสองนิ้ว | ซูมกล้อง | [Implemented] |

![HUD บนมือถือ (แนวนอน)](assets/screens/ui_mobile_hud.png){width=75%}

## การเล็งสกิล

| ชนิดการเล็ง | PC (เมาส์) | Keyboard Only / มือถือ |
| --- | --- | --- |
| เป้าหมายเดียว | ใช้กับเป้าที่เลือก | ใช้กับเป้าที่ล็อก |
| พื้นที่ด้านหน้า | หันตามเมาส์ แสดงพื้นที่ก่อนร่าย | หันตามเป้าที่ล็อก / ลากเล็งบนมือถือ |
| เลือกจุดบนพื้น | คลิกจุดที่ต้องการ | จุดของเป้าที่ล็อก / ลากเล็งบนมือถือ |
| รอบตัว / บัฟตัวเอง | ร่ายทันที | ร่ายทันที |

มินิแมปซูม 3.75 เท่า [Implemented]

# BGM และ SFX {#audio}

## BGM

| เพลง | ใช้ที่ | สถานะ |
| --- | --- | --- |
| main_menu | เมนูหลัก | [Implemented] |
| ashen_zone | แผนที่ประเภท ashen (Ashen Crossroads) | [Implemented] |
| dawnkeep | Dawnkeep | [Implemented] |

เปลี่ยนเพลงแบบเฟด 1 วินาที [Implemented]

## ระดับเสียงเริ่มต้น

| ช่อง | ค่าเริ่มต้น |
| --- | --- |
| Master | 100% |
| Music | 70% |
| SFX | 80% |

เสียงในโลกเกมดังเต็มที่ภายใน 3 ช่อง และเงียบที่ 13 ช่อง [Implemented]

## SFX (30 เสียง)

| SFX | ใช้เมื่อ | สถานะ |
| --- | --- | --- |
| monster_voidmite_attack | Void Mite: โจมตี | [Implemented] |
| monster_voidmite_hit | Void Mite: โดนโจมตี | [Implemented] |
| monster_voidmite_death | Void Mite: ตาย | [Implemented] |
| monster_avian_attack | Dark Avian: โจมตี | [Implemented] |
| monster_avian_hit | Dark Avian: โดนโจมตี | [Implemented] |
| monster_avian_death | Dark Avian: ตาย | [Implemented] |
| monster_wolf_attack | Mutant Wolf: โจมตี | [Implemented] |
| monster_wolf_hit | Mutant Wolf: โดนโจมตี | [Implemented] |
| monster_wolf_death | Mutant Wolf: ตาย | [Implemented] |
| monster_boar_attack | Mutant Boar: โจมตี | [Implemented] |
| monster_boar_hit | Mutant Boar: โดนโจมตี | [Implemented] |
| monster_boar_death | Mutant Boar: ตาย | [Implemented] |
| attack_unarmed | โจมตีปกติ: มือเปล่า | [Implemented] |
| attack_dagger | โจมตีปกติ: Dagger | [Implemented] |
| attack_greatsword | โจมตีปกติ: Greatsword | [Implemented] |
| attack_sword_shield | โจมตีปกติ: Sword & Shield | [Implemented] |
| hit_male | ผู้เล่นชายโดนโจมตี | [Implemented] |
| hit_female | ผู้เล่นหญิงโดนโจมตี | [Implemented] |
| skill_power_thrust | Power Thrust | [Implemented] |
| heal | Heal | [Implemented] |
| skill_cleaving_strike | Cleaving Strike (จังหวะโดน) | [Implemented] |
| skill_crescent_slash | Crescent Slash (จังหวะโดน) | [Implemented] |
| skill_earthshatter | Earthshatter (จังหวะโดน) | [Implemented] |
| skill_shield_bash | Shield Bash (จังหวะโดน) | [Implemented] |
| skill_sword_tempest | Sword Tempest (จังหวะโดน) | [Implemented] |
| skill_shield_shockwave_slam | Shield Shockwave (จังหวะโดน) | [Implemented] |
| skill_shield_shockwave_lightning | Shield Shockwave (สายฟ้า VFX) | [Implemented] |
| cast_stomp | ร่ายบัฟด้วย Greatsword (War Cry / Iron Will) | [Implemented] |
| shield_tap | ร่ายบัฟด้วย Sword & Shield และท่าเคาะโล่ของ Jack / Sonny | [Implemented] |
| party_buff | สำรองไว้สำหรับบัฟปาร์ตี้ (ยังไม่ใช้) | [Planned] |

# ระบบในอนาคตและการออกแบบที่ยังไม่ได้กำหนด {#future}

| หัวข้อ | สถานะปัจจุบัน | สถานะ |
| --- | --- | --- |
| การเรียนสกิล Vanguard (คัมภีร์, ราคา) | สกิลพร้อมใช้ในระบบแต่ไม่มีวิธีได้มา | [ยังไม่ได้กำหนด] |
| Skill EXP / การอัปสกิล Lv.2–5 | มีตารางค่าแล้ว ไม่มีกฎการเพิ่มเลเวล | [ยังไม่ได้กำหนด] |
| สมดุล Base Status ของ Vanguard | แข็งแกร่งเกินกว่าที่ออกแบบไว้มาก | [Proposed] |
| เงื่อนไขก่อนหน้าของโหนด Vanguard | ใช้ Root → Mastery → สาย, ไม่บังคับลำดับในสาย | [ยังไม่ได้กำหนด] |
| การปัด SP | ไม่ปัดเศษ | [ยังไม่ได้กำหนด] |
| เพดานลดความเสียหาย 25% / DEF 85% | ข้อเสนอใน V3 ยังไม่ใส่ | [Proposed] |
| Executioner / Juggernaut | +10% ธรรมดา อาจเปลี่ยนเป็นคอมโบ | [ยังไม่ได้กำหนด] |
| สมดุลการสวนกลับ | 100% ATK, โอกาส 0% ถ้าไม่มีโหนด | [ยังไม่ได้กำหนด] |
| บัฟเมื่อตาย / ในเซฟ | คงอยู่หลังตาย ไม่บันทึกในเซฟ | [ยังไม่ได้กำหนด] |
| การดรอปไอเท็มจากมอนสเตอร์ | ไม่มี | [ยังไม่ได้กำหนด] |
| ร้านค้า ราคา และการใช้ Gold | มี Gold แต่ยังไม่มีที่ใช้ | [ยังไม่ได้กำหนด] |
| ไอเท็ม Hat / Shoes / Charm | มีช่องแต่ไม่มีไอเท็ม | [Planned] |
| คลาสอื่น | มีเฉพาะ Drifter และ Vanguard | [Planned] |
| เลเวลเกิน 50 / คลาสขั้นสูง | - | [ยังไม่ได้กำหนด] |
| ไอคอนสกิล Vanguard | ใช้ไอคอน Passive แทน | [Planned] |
| ท่าโจมตีมือเปล่าของ Vanguard / VFX Counter | ไม่มี asset | [Planned] |
| Ranged ATK, MATK, MDEF, Material Find | คำนวณแล้วแต่ไม่มีผลในการต่อสู้ | [ยังไม่ได้กำหนด] |
| SFX บัฟปาร์ตี้ / ระบบปาร์ตี้ | มีไฟล์เสียงสำรองไว้ | [Planned] |
| แผนที่ใหม่และเมืองเล็กอีก 5 เมือง | - | [Planned] |
| บท Quest (ภารกิจปกติ) | ยังไม่มีในเล่มนี้ | [Planned] |
| ระบบออนไลน์ / ผู้เล่นหลายคน | - | [ยังไม่ได้กำหนด] |
