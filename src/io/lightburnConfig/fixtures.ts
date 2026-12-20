/** Realistic LightBurn samples used by parser tests. */

export const SAMPLE_LBDEV = `{
  "DeviceList": [
    {
      "DisplayName": "Ortur LM2Pro",
      "Name": "GRBL",
      "Type": "Serial",
      "Width": 400,
      "Height": 400,
      "HomeOnStartup": true,
      "Settings": {
        "AirAssistM7": false,
        "BaudRate": 115200,
        "CutOrigin": 0,
        "EnableZ": false,
        "EndGCode": "M5",
        "OptimizeZ": false,
        "RelativeZOnly": false,
        "S_Scale": 1000,
        "Sim_RapidSpeed": 400,
        "StartGCode": "G21"
      }
    }
  ]
}`;

export const SAMPLE_RUIDA_LBDEV = `{
  "DeviceList": [
    {
      "DisplayName": "Hoshiguma",
      "Name": "Ruida",
      "Type": "Serial",
      "Width": 600,
      "Height": 400,
      "HomeOnStartup": true,
      "Settings": {
        "CutOrigin": 0,
        "EnableZ": true,
        "OptimizeZ": true,
        "RelativeZOnly": true
      }
    }
  ]
}`;

export const SAMPLE_PREFS = `{
  "DeviceList": [
    {
      "DisplayName": "Shop GRBL",
      "Name": "GRBL",
      "Width": 300,
      "Height": 200,
      "HomeOnStartup": false,
      "Settings": {
        "BaudRate": 115200,
        "CutOrigin": 2,
        "GridSnapEnabled": true,
        "GridSpacing": 5,
        "S_Scale": 1000,
        "Units": 1
      }
    }
  ],
  "GridSnapEnabled": true,
  "GridSpacing": 5,
  "LockAspect": true,
  "MoveJogDistance": 10,
  "MoveJogSpeed": 100,
  "MoveJogZSpeed": 10,
  "ObjSnapEnabled": true,
  "Language": "en",
  "units": 1
}`;

export const SAMPLE_CLB = `<?xml version="1.0" encoding="UTF-8"?>
<LightBurnLibrary DisplayName="Shop materials">
  <Material name="Plywood">
    <Entry Thickness="3.0000" Desc="Cut">
      <CutSetting type="Cut">
        <speed Value="18"/>
        <maxPower Value="55"/>
        <minPower Value="45"/>
        <numPasses Value="1"/>
        <interval Value="0.1"/>
        <kerf Value="0.15"/>
        <zOffset Value="0"/>
        <runBlower Value="1"/>
      </CutSetting>
    </Entry>
    <Entry Thickness="3.0000" Desc="Engrave">
      <CutSetting type="Scan">
        <speed Value="120"/>
        <maxPower Value="35"/>
        <minPower Value="10"/>
        <numPasses Value="1"/>
        <interval Value="0.08"/>
        <kerf Value="0"/>
        <runBlower Value="0"/>
      </CutSetting>
    </Entry>
  </Material>
  <Material name="Acrylic">
    <Entry Thickness="-1.0000" NoThickTitle="Mark" Desc="Logo">
      <CutSetting type="Image">
        <speed Value="200"/>
        <maxPower Value="25"/>
        <minPower Value="5"/>
        <numPasses Value="1"/>
        <interval Value="0.085"/>
      </CutSetting>
    </Entry>
  </Material>
</LightBurnLibrary>`;

export const SAMPLE_LBSET = `{
  "Name": "GRBL",
  "Settings": [
    { "Desc": "Max spindle speed (RPM), S-Value max ($30)", "ID": "0x1e", "Value": 1000 },
    { "Desc": "Laser mode enable ($32)", "ID": "0x20", "Value": true },
    { "Desc": "X Max travel (mm) ($130)", "ID": "0x82", "Value": 400 },
    { "Desc": "Y Max travel (mm) ($131)", "ID": "0x83", "Value": 430 },
    { "Desc": "X Max rate (mm/min) ($110)", "ID": "0x6e", "Value": 4000 }
  ]
}`;

export function encode(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}
