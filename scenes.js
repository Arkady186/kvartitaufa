const SCENES = {
 "corridor": {
  "title": "Коридор",
  "yaw": -5,
  "pitch": 0,
  "links": [
   {
    "yaw": -43.5,
    "pitch": -23.5,
    "to": "kitchen",
    "text": "Кухня"
   },
   {
    "yaw": 4.6,
    "pitch": -30.9,
    "to": "hall",
    "text": "Зал"
   },
   {
    "yaw": 107.3,
    "pitch": -32.5,
    "to": "bath",
    "text": "Ванная"
   }
  ]
 },
 "kitchen": {
  "title": "Кухня",
  "yaw": -60,
  "pitch": 5,
  "links": [
   {
    "yaw": 163.1,
    "pitch": -14.0,
    "to": "corridor",
    "text": "В коридор"
   },
   {
    "yaw": -7.5,
    "pitch": -31.0,
    "to": "kitchen2",
    "text": "К окну"
   }
  ]
 },
 "kitchen2": {
  "title": "Кухня у окна",
  "yaw": 150,
  "pitch": 3,
  "links": [
   {
    "yaw": 172.5,
    "pitch": -31.0,
    "to": "kitchen",
    "text": "К гарнитуру"
   }
  ]
 },
 "hall": {
  "title": "Зал",
  "yaw": 8,
  "pitch": 10,
  "links": [
   {
    "yaw": -163.7,
    "pitch": -37.5,
    "to": "corridor",
    "text": "В коридор"
   },
   {
    "yaw": 3.8,
    "pitch": -20.9,
    "to": "hall2",
    "text": "К окну"
   }
  ]
 },
 "hall2": {
  "title": "Зал у окна",
  "yaw": 170,
  "pitch": 8,
  "links": [
   {
    "yaw": -176.2,
    "pitch": -20.9,
    "to": "hall",
    "text": "Назад"
   }
  ]
 },
 "bath": {
  "title": "Ванная",
  "yaw": 80,
  "pitch": -5,
  "links": [
   {
    "yaw": -96.8,
    "pitch": -52.2,
    "to": "corridor",
    "text": "В коридор"
   }
  ]
 }
};
