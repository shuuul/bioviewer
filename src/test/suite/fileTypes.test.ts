import * as assert from "assert";
import {
    buildFileFilters,
    getFileConfig,
    isSupportedFileName
} from "../../commands/fileTypes";
import { shouldCompressForRemote } from "../../commands/fileCommands";

suite("BioViewer File Types Test Suite", () => {
    test("Should recognize CMM marker files", () => {
        assert.deepStrictEqual(getFileConfig("sites.cmm"), {
            command: "loadMarkers",
            format: "cmm",
            label: "sites",
            isCompressed: false
        });
        assert.deepStrictEqual(getFileConfig("sites.cmm.gz"), {
            command: "loadMarkers",
            format: "cmm",
            label: "sites",
            isCompressed: true
        });
    });

    test("Should select the native parser for each small molecule format", () => {
        for (const [extension, format] of [
            ["sdf", "sdf"], ["sd", "sdf"], ["mol", "mol"],
            ["mol2", "mol2"], ["pdbqt", "pdbqt"]
        ]) {
            for (const suffix of [`.${extension}`, `.${extension}.gz`, `.${extension.toUpperCase()}.GZ`]) {
                const config = getFileConfig(`ligand${suffix}`);
                assert.strictEqual(config?.format, format);
                assert.strictEqual(config?.command, "loadStructure");
                assert.strictEqual(config?.label, "ligand");
            }
        }
    });

    test("Should expose marker file filters", () => {
        assert.deepStrictEqual(buildFileFilters()["Marker Files"], ["cmm", "cmm.gz"]);
    });

    test("Should recognize supported file names including gzip", () => {
        assert.ok(isSupportedFileName("structure.pdb"));
        assert.ok(isSupportedFileName("STRUCTURE.PDB.GZ"));
        assert.ok(isSupportedFileName("map.mrc.gz"));
        assert.ok(!isSupportedFileName("notes.txt"));
        assert.ok(!isSupportedFileName("pdb"));
    });
});

suite("BioViewer Remote Transfer Test Suite", () => {
    test("Large uncompressed files compress only in remote sessions", () => {
        const mb = 1024 * 1024;
        // Local sessions never compress: compute and display both happen locally anyway.
        assert.strictEqual(shouldCompressForRemote(undefined, false, 4 * mb), false);
        assert.strictEqual(shouldCompressForRemote("", false, 4 * mb), false);
        // Remote sessions compress large uncompressed payloads crossing the network.
        assert.strictEqual(shouldCompressForRemote("ssh-remote", false, 4 * mb), true);
        assert.strictEqual(shouldCompressForRemote("ssh-remote", false, mb), true);
        // Small files and already-compressed inputs go as-is.
        assert.strictEqual(shouldCompressForRemote("ssh-remote", false, mb - 1), false);
        assert.strictEqual(shouldCompressForRemote("ssh-remote", true, 4 * mb), false);
    });
});
