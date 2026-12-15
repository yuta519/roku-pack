{
  description = "Roku Pack development shell";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixpkgs-unstable";

  outputs =
    { nixpkgs, ... }:
    let
      # nixpkgs-unstable no longer supports x86_64-darwin (Intel Macs) since Nixpkgs 26.11.
      systems = [ "aarch64-darwin" "x86_64-linux" "aarch64-linux" ];
      forAllSystems = f: nixpkgs.lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});
    in
    {
      # Node 24 matches .nvmrc (Expo needs Node 22.13 or later); npm comes with it.
      devShells = forAllSystems (pkgs: {
        default = pkgs.mkShell {
          packages = [ pkgs.nodejs_24 pkgs.git ];
        };
      });
    };
}
