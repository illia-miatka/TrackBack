using Dynastream.Fit;

namespace FitFix.Core.Fit;

/// <summary>
/// Writes messages through the SDK's encoder and states every message's own definition: the SDK is
/// never left to fit a message into the definition of an earlier one.
/// <para>
/// The SDK has a process-wide defect there. <see cref="Encode.Write(Mesg)"/> reuses the previous
/// definition for a message that carries <em>fewer</em> fields, and fills each gap through the
/// field of the SDK's shared template for that message type — which leaves a value in the
/// template. Every message of the type built afterwards, by the encoder or by the decoder, is then
/// born with that field: a file with no power at all comes out with 65535 W, a lap with no average
/// speed with 65535 m/s (measured 2026-12-09 and 2026-12-10 on the SDK alone). A repair loses
/// fields in the ordinary course — the power a device derived from a dead GPS is dropped (FR-6), a
/// lap that was nothing but a pause has no average speed. With a definition that matches each
/// message exactly there is no gap to fill, for any message and any field type.
/// </para>
/// </summary>
internal sealed class FitMessageEncoder(Encode encoder)
{
    private MesgDefinition? _current;

    public void Write(Mesg mesg)
    {
        var definition = new MesgDefinition(mesg);

        // Each supports the other only when both are the same message type with the same fields at
        // the same sizes; one direction alone is exactly the reuse that leaves a gap.
        if (_current is null || !_current.Supports(definition) || !definition.Supports(_current))
        {
            encoder.Write(definition);
            _current = definition;
        }

        encoder.Write(mesg);
    }
}
